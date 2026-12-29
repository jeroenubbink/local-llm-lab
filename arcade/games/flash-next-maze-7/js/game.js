/* OVERCLOCK — game.js : shell around the simulation.
   Everything that moves, hunts and dies lives in js/entities.js (OC.Sim) — the
   exact same code tools/bot.mjs runs headless.  This file only draws it, keeps
   score, and moves between screens.

   Round 3 look: the whole 16:9 screen is one themed machine.  The maze is a
   textured slab with depth (highlighted top edges, inner shadows, grain,
   panel seams) carved out of it, the daemon core is embedded inside the slab,
   the margins carry the big HUD and a themed scene, and light comes from the
   players themselves: the process lights its own corridors, daemons glow in
   their own colours.  The static art (scene + slab) renders once per maze
   into an offscreen canvas; every frame draws only what moves. */
(function (root) {
  'use strict';
  var OC = root.OC;
  var T = OC.T, COLS = OC.COLS, ROWS = OC.ROWS, VW = OC.VW, VH = OC.VH;
  var K = T / 26;                       // round-2 art was tuned for T=26
  var F, S, I, PT;

  var C = {
    bg: '#03040c',
    lime: '#c9ff4d',
    cyan: '#3df2ff',
    amber: '#ffe27a',
    ink: '#6f93b8',
    inkDim: '#6a8db0',
    inkFaint: '#4d7093',
    paper: '#eafcff'
  };

  var SHAPE = {
    sentinel: 'sentinel', phantom: 'phantom', stalker: 'captain',
    drifter: 'drone', warden: 'warden'
  };

  /* rounded-rect path helper */
  function rr(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /* tiny deterministic noise tile, reused as a pattern */
  function noisePattern(ctx, rng, alpha) {
    var tile = document.createElement('canvas');
    tile.width = tile.height = 96;
    var t = tile.getContext('2d');
    var img = t.createImageData(96, 96);
    for (var i = 0; i < img.data.length; i += 4) {
      var v = 120 + (rng() * 2 - 1) * 90;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = alpha;
    }
    t.putImageData(img, 0, 0);
    return ctx.createPattern(tile, 'repeat');
  }

  /* HSL helpers: the wall material is derived from the theme's own hue but
     pushed far lighter than the corridor floor, so the maze reads as carved
     channels at a glance instead of neon outlines on black. */
  function hexToHsl(hex) {
    var r = parseInt(hex.slice(1, 3), 16) / 255,
        g = parseInt(hex.slice(3, 5), 16) / 255,
        b = parseInt(hex.slice(5, 7), 16) / 255;
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    var h = 0, s = 0, l = (mx + mn) / 2;
    if (d > 0) {
      s = d / (1 - Math.abs(2 * l - 1));
      if (mx === r) h = ((g - b) / d) % 6;
      else if (mx === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60; if (h < 0) h += 360;
    }
    return [h, s, l];
  }
  function hslCss(h, s, l) {
    return 'hsl(' + Math.round(h) + ',' + Math.round(OC.clamp(s, 0, 1) * 100) + '%,' +
      Math.round(OC.clamp(l, 0, 1) * 100) + '%)';
  }
  function hexRgb(hex) {
    return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
  }

  /* the engraved board pattern per theme, drawn in low-alpha dark +
     theme-tinted light pairs so walls read as machined material — circuit
     traces, heatsink fins, buses, etched rings, memory chips, hex plating —
     and every grid's board carries its own hue. */
  function wallMotif(ctx, rng, scene, wx, wy, hl) {
    var i;
    if (scene === 'circuit') {
      if (rng() < 0.62) {   // copper trace with an elbow and a via
        var ty1 = wy + 8 + rng() * 30, tx = wx + 12 + rng() * 24, ty2 = wy + 8 + rng() * 34;
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(0,0,0,0.20)'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(wx - 2, ty1); ctx.lineTo(tx, ty1);
        ctx.lineTo(tx, ty2); ctx.lineTo(wx + 52, ty2); ctx.stroke();
        ctx.strokeStyle = hl(0.10); ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = 'rgba(0,0,0,0.24)';
        ctx.beginPath(); ctx.arc(tx, ty1, 5, 0, OC.tau); ctx.fill();
        ctx.fillStyle = hl(0.20);
        ctx.beginPath(); ctx.arc(tx, ty1 - 1, 2.2, 0, OC.tau); ctx.fill();
      } else {              // solder-pad cluster
        ctx.fillStyle = 'rgba(0,0,0,0.16)';
        for (i = 0; i < 3; i++) ctx.fillRect(wx + 8 + i * 12, wy + 10 + rng() * 24, 7, 7);
      }
    } else if (scene === 'vents') {
      // heat-sink fins: dark slots with a lit lower lip
      for (i = 6 + rng() * 4; i < T - 5; i += 10) {
        ctx.fillStyle = 'rgba(0,0,0,0.34)';
        ctx.fillRect(wx + 5, wy + i, T - 10, 4);
        ctx.fillStyle = hl(0.15);
        ctx.fillRect(wx + 5, wy + i + 4, T - 10, 1.5);
      }
    } else if (scene === 'buslanes') {
      // parallel bus lines with solder pads
      for (i = 0; i < 4; i++) {
        var bx = wx + 9 + i * 11;
        ctx.fillStyle = 'rgba(0,0,0,0.26)'; ctx.fillRect(bx, wy - 2, 3, T + 4);
        ctx.fillStyle = hl(0.13); ctx.fillRect(bx + 3, wy - 2, 1, T + 4);
      }
      if (rng() < 0.4) {
        ctx.fillStyle = 'rgba(0,0,0,0.30)'; ctx.fillRect(wx + 12, wy + 16, 26, 18);
        ctx.fillStyle = hl(0.15); ctx.fillRect(wx + 12, wy + 16, 26, 1.5);
      }
    } else if (scene === 'rings') {
      // etched ring-buffer arcs from a tile corner
      var cxr = wx + (rng() < 0.5 ? 4 : T - 4), cyr = wy + (rng() < 0.5 ? 4 : T - 4);
      var rad = 16 + rng() * 18, a0 = rng() * 6;
      ctx.strokeStyle = 'rgba(0,0,0,0.28)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(cxr, cyr, rad, a0, a0 + 3.4); ctx.stroke();
      ctx.strokeStyle = hl(0.15); ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(cxr, cyr, rad - 3, a0, a0 + 3.4); ctx.stroke();
    } else if (scene === 'strata') {
      // memory chips: dark body with bright pins
      var cw = 32 + rng() * 6, chh = 18;
      var chx = wx + (T - cw) / 2, chy = wy + 13;
      ctx.fillStyle = 'rgba(0,0,0,0.26)';
      rr(ctx, chx, chy, cw, chh, 3); ctx.fill();
      ctx.fillStyle = hl(0.22);
      for (i = 0; i < 5; i++) {
        ctx.fillRect(chx + 4 + i * (cw - 8) / 4.3, chy - 2, 2, 3);
        ctx.fillRect(chx + 4 + i * (cw - 8) / 4.3, chy + chh - 1, 2, 3);
      }
    } else { // 'core'
      // hex plating with a lit inner line
      var hx = wx + T / 2, hy = wy + T / 2, hr = 20;
      ctx.strokeStyle = 'rgba(0,0,0,0.22)'; ctx.lineWidth = 2.4;
      ctx.beginPath();
      for (i = 0; i < 6; i++) {
        var a1 = i * OC.tau / 6 + 0.52;
        ctx[i ? 'lineTo' : 'moveTo'](hx + Math.cos(a1) * hr, hy + Math.sin(a1) * hr);
      }
      ctx.closePath(); ctx.stroke();
      ctx.strokeStyle = hl(0.14); ctx.lineWidth = 1;
      ctx.stroke();
      if (rng() < 0.35) { ctx.fillStyle = hl(0.24); ctx.beginPath(); ctx.arc(hx, hy, 3, 0, OC.tau); ctx.fill(); }
    }
  }

  var G = {
    state: 'boot', stateT: 0, time: 0,
    canvas: null, ctx: null, mazeLayer: null, lightCv: null,
    levelIdx: 0, score: 0, hi: 0, lives: 3, nextExtra: 0,
    sim: null, demo: null,
    diedThisLevel: false, hitstop: 0, slowmo: 0.35, timeScale: 1, playIntro: 0,
    popups: [], menuIndex: 0, menuItems: [], settingsIndex: 0,
    flash: 0, newBest: false, audioReady: false, dpr: 1, wipe: 0,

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
            { label: 'SETTINGS', act: function () { G.settingsIndex = 0; G.setState('settings'); } },
            { label: 'BACK (TITLE)', act: function () { G.setState('title'); } }
          ];
          this.menuIndex = 0;
          S.setTrack('menu');
          break;
        case 'settings':
          S.setTrack('menu');
          break;
        case 'ready':
          S.setTrack('game');
          break;
        case 'play':
          this.playIntro = 1.5;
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
          this.addScore(this.clearBonus, VW / 2, 320, C.lime);
          if (!this.diedThisLevel && this.lives < OC.LIVES_MAX) {
            this.lives++;
            this.addPopup('CLEAN SWEEP  +1 LIFE', VW / 2, 200, C.cyan, 2.4);
          }
          break;
        case 'gameover':
          S.setTrack(null);
          S.sfx.gameOver();
          this.saveRun();
          break;
        case 'victory':
          S.setTrack('menu');
          S.sfx.extraLife();
          this.saveRun();
          break;
        case 'howto':
        case 'scores':
          S.setTrack('menu');
          break;
      }
      // screen wipe: bars slide off the new screen so transitions feel built
      if (['title', 'menu', 'ready', 'clear', 'gameover', 'victory', 'settings', 'howto', 'scores'].indexOf(s) >= 0) this.wipe = 0.001;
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
      S.setMusicTheme(this.sim.cfg.theme);
      this.mazeLayer = this.buildMazeLayerFor(this.sim.maze);
      this.diedThisLevel = false;
      this.popups.length = 0;
      PT.clear();
      var g = this;
      this.sim.player.onTurn = function () { this.lastTurn = g.time; };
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
          this.addPopup('EXTRA LIFE', VW / 2, 240, C.cyan, 1.6);
        }
      }
      if (x !== undefined) this.addPopup(String(n), x, y, color || '#fff', 0.9);
    },
    addPopup: function (text, x, y, color, life) {
      this.popups.push({ text: text, x: x, y: y, color: color || '#fff', t: 0, life: life || 1 });
    },
    addPopupTile: function (text, c, r, color, life) {
      this.addPopup(text, OC.tileCenterX(c), OC.tileCenterY(r) - 10 * K, color, life);
    },

    /* ------------------------------- update ----------------------------- */
    update: function (dt) {
      this.time += dt;
      this.stateT += dt;
      OC.shake.update(dt);
      if (this.state === 'dying') this.slowmo = Math.min(1, this.slowmo + dt * 0.5);
      if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 3);
      if (this.wipe > 0) { this.wipe += dt * 1.6; if (this.wipe > 0.62) this.wipe = 0; }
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
        case 'settings': this.updateSettings(); break;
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
          // sparkle sweep: the purged grid lights up cell by cell
          if (this.stateT < 1.35 && OC.random() < 0.6) {
            var sc = OC.randInt(0, COLS - 1), sr = OC.randInt(0, ROWS - 1);
            if (this.sim.maze.grid[sr * COLS + sc] === 0)
              PT.burst(OC.tileCenterX(sc), OC.tileCenterY(sr),
                [C.lime, this.sim.cfg.theme.trim, '#ffffff'], 4,
                { speed: 90 * K, life: 0.8, size: 2.4 * K });
          }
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
      // "READY… GO!": the world is alive but frozen until the crew wakes up
      if (this.playIntro > 0) {
        var was = this.playIntro;
        this.playIntro -= dt;
        if (was > 0.55 && this.playIntro <= 0.55) S.sfx.uiConfirm();
        PT.update(dt);
        return;
      }
      var sim = this.sim;
      var pxPrev = sim.player.x;
      sim.setIntent(I.moveDir, true, I.boostHeld);
      sim.update(dt);
      // warp tunnel crossing: flash, sparks at both mouths, a push of speed sound
      if (Math.abs(sim.player.x - pxPrev) > COLS / 2) {
        var th = sim.cfg.theme;
        var wy = this.py(sim.player.y);
        this.flash = Math.max(this.flash, 0.28);
        PT.burst(OC.MAZE_X + 6, wy, [th.accent, '#ffffff'], 14,
          { speed: 300 * K, life: 0.45, size: 3 * K, square: true, angle: 0, spread: 1.4 });
        PT.burst(OC.MAZE_X + COLS * T - 6, wy, [th.accent, '#ffffff'], 14,
          { speed: 300 * K, life: 0.45, size: 3 * K, square: true, angle: Math.PI, spread: 1.4 });
        S.sfx.boost();
        OC.shake.kick(3, 0.12);
      }
      this.handleEvents();
      PT.update(dt);
      // the music listens: the closer the nearest hunter, the more layers play
      var near = 99;
      for (var i = 0; i < sim.daemons.length; i++) {
        var d = sim.daemons[i];
        if (d.state !== 'out' && d.state !== 'leaving') continue;
        var dd = OC.dist(sim.player.x, sim.player.y, d.x, d.y, true);
        if (dd < near) near = dd;
      }
      S.setTension(sim.frightT > 0 ? 0.25 : OC.clamp(1 - (near - 1.5) / 5.5, 0, 1));
    },
    resetTension: function () { S.setTension(0); },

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
            PT.burst(x, y, [this.sim.cfg.theme.dot, '#ffffff'], 2, { speed: 60 * K, life: 0.3, size: 1.6 * K });
            break;
          case 'power':
            S.sfx.power();
            this.addScore(SC.power, x, y, '#ff7ad9');
            PT.burst(x, y, ['#ff7ad9', '#ffffff', C.cyan], 26, { speed: 240 * K, life: 0.6, size: 3 * K, square: true });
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
            PT.burst(x, y, [C.cyan, '#ffffff', C.amber], 30, { speed: 300 * K, life: 0.7, size: 3.2 * K, square: true });
            // ring shockwave + a moment of slow motion: the catch lands
            for (var ai = 0; ai < 12; ai++) {
              var an = ai / 12 * OC.tau;
              PT.spawn(x + Math.cos(an) * 8, y + Math.sin(an) * 8,
                { vx: Math.cos(an) * 280 * K, vy: Math.sin(an) * 280 * K,
                  life: 0.34, size: 3 * K, color: '#ffffff', square: true });
            }
            this.timeScale = 0.22;
            this.flash = Math.max(this.flash, 0.22);
            OC.shake.kick(4, 0.18);
            I.rumble(0.5, 0.3, 120);
            break;
          case 'dropSpawn':
            S.sfx.drop();
            this.addPopupTile('DATA DROP', e.c, e.r, C.amber, 1.2);
            break;
          case 'drop':
            S.sfx.drop();
            this.addScore(SC.drop, x, y, C.amber);
            PT.burst(x, y, [C.amber, '#ffffff'], 22, { speed: 210 * K, life: 0.6, size: 3 * K, square: true });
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
      this.resetTension();
      S.setTrack(null);
      S.sfx.death();
      // slow-motion death: the world sinks to a crawl and eases back while
      // the crew carries the signal away
      this.slowmo = 0.18;
      this.timeScale = 0.3;
      OC.shake.kick(18, 0.5);
      I.rumble(0.9, 0.6, 380);
      var x = OC.tileCenterX(e.c), y = OC.tileCenterY(e.r);
      PT.burst(x, y, [C.lime, '#ffffff', C.cyan], 52, { speed: 340 * K, life: 0.9, size: 3.4 * K, square: true });
      this.addPopup('SIGNAL LOST', x, y - 30 * K, '#ff5a6e', 1.4);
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

    /* settings: up/down select, left/right adjust, confirm toggles */
    updateSettings: function () {
      var items = [
        { key: 'music', label: 'MUSIC' },
        { key: 'sfx', label: 'EFFECTS' },
        { key: 'sound', label: 'SOUND' },
        { key: 'back', label: 'BACK' }
      ];
      var it = items[this.settingsIndex];
      if (I.pressed('up')) { this.settingsIndex = (this.settingsIndex + items.length - 1) % items.length; S.sfx.uiMove(); }
      if (I.pressed('down')) { this.settingsIndex = (this.settingsIndex + 1) % items.length; S.sfx.uiMove(); }
      var adj = function (v) { return OC.clamp(Math.round(v * 10) / 10, 0, 1); };
      if (it.key === 'music' || it.key === 'sfx') {
        if (I.pressed('left') || I.pressed('right')) {
          var d = I.pressed('right') ? 0.1 : -0.1;
          if (it.key === 'music') S.setMusicVol(adj((S.musicVol || 0.8) + d));
          else S.setSfxVol(adj((S.sfxVol || 0.8) + d));
          S.sfx.uiMove();
        }
      }
      if (it.key === 'sound' && I.pressed('confirm')) this.toggleSound();
      if ((it.key === 'back' && I.pressed('confirm')) || I.pressed('back') || I.pressed('pause')) {
        S.sfx.uiBack();
        this.setState('menu');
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
        p.t += dt; p.y -= dt * 40;
        if (p.t > p.life) this.popups.splice(i, 1);
      }
    },

    /* -------------------------- attract-mode demo ----------------------- */
    buildDemo: function () {
      var sim = new OC.Sim(0);
      for (var i = 0; i < sim.daemons.length; i++) {
        sim.daemons[i].releaseAt = 0.6 + i * 2.2;
      }
      var g = this;
      sim.player.onTurn = function () { this.lastTurn = g.time; };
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

    /* ======================================================================
       STATIC ART — one offscreen canvas per maze, built once.
       Scene (margins) -> slab with texture and depth -> daemon core built
       into the slab -> gates -> tunnel mouths -> mood light + vignette.
       ====================================================================== */
    buildMazeLayerFor: function (maze) {
      var theme = this.themeFor(maze);
      var cv = document.createElement('canvas');
      cv.width = VW; cv.height = VH;
      var ctx = cv.getContext('2d');
      var rng = OC.mulberry32(9173 + theme.key * 7717 + OC.MAZES.indexOf(maze.def) * 101 + 13);
      var self = this;

      var MW = COLS * T, MH = ROWS * T;   // maze rectangle
      var MX = OC.MAZE_X, MY = OC.MAZE_Y;
      var left0 = 18, left1 = MX - 26;    // margin bands
      var right0 = MX + MW + 26, right1 = VW - 18;

      /* ---- sky ---- */
      var sky = ctx.createLinearGradient(0, 0, VW * 0.35, VH);
      sky.addColorStop(0, theme.bg[0]);
      sky.addColorStop(1, theme.bg[1]);
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, VW, VH);

      /* ---- themed scene in the margins ---- */
      this.drawSceneMargin(ctx, rng, theme, left0, 18, left1 - left0, VH - 36, left1);
      this.drawSceneMargin(ctx, rng, theme, right0, 18, right1 - right0, VH - 36, right0);

      /* ---- the maze bed: outside the maze's outline the machine case falls
         away into a dark, dimmed version of the theme's scene ---- */
      this.drawSceneBed(ctx, rng, theme, MX, MY, MW, MH);

      /* ---- silhouette: only wall pieces inside the maze's outline are
         board material; wall mass farther than 2 tiles from any corridor
         (and not the daemon core) is outside scene, not slab ---- */
      var shape = this.slabGrid(maze);
      var slab = shape.slab;
      /* distance from every slab cell to the nearest corridor/outside edge:
         deep inside a large slab the engraved pattern quiets down, so big
         wall masses read as one machined block instead of wallpaper */
      var wdist = new Int16Array(COLS * ROWS).fill(-1);
      (function () {
        var q = [];
        for (var rd = 0; rd < ROWS; rd++) for (var cd = 0; cd < COLS; cd++) {
          var id = rd * COLS + cd;
          if (slab[id] !== 1) { wdist[id] = 0; q.push(id); }
        }
        for (var qi = 0; qi < q.length; qi++) {
          var cur = q[qi], cr = (cur / COLS) | 0, cc = cur % COLS, dd = wdist[cur] + 1;
          var nb = [[cr - 1, cc], [cr + 1, cc], [cr, cc - 1], [cr, cc + 1]];
          for (var nI = 0; nI < 4; nI++) {
            var nr2 = nb[nI][0], nc2 = nb[nI][1];
            if (nr2 < 0 || nr2 >= ROWS || nc2 < 0 || nc2 >= COLS) continue;
            var nId = nr2 * COLS + nc2;
            if (wdist[nId] === -1) { wdist[nId] = dd; q.push(nId); }
          }
        }
      })();
      function slabPath(g2) {
        g2.beginPath();
        for (var r9 = 0; r9 < ROWS; r9++)
          for (var c9 = 0; c9 < COLS; c9++)
            if (slab[r9 * COLS + c9] === 1) g2.rect(MX + c9 * T, MY + r9 * T, T, T);
      }
      /* slab shadow: the shaped maze board sits above the scene, and the
         shadow falls only around the actual silhouette */
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.85)';
      ctx.shadowBlur = 50; ctx.shadowOffsetY = 16;
      ctx.fillStyle = 'rgba(0,0,0,1)';
      slabPath(ctx);
      ctx.fill();
      ctx.restore();

      /* material helpers: derive per-theme shades so walls read lighter
         than the carved corridors without editing every theme by hand */
      function mixHex(a, b, t) {
        function p(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
        var A = p(a), B = p(b), s = '#';
        for (var mi = 0; mi < 3; mi++) {
          var v = Math.round(A[mi] + (B[mi] - A[mi]) * t);
          s += (v < 16 ? '0' : '') + v.toString(16);
        }
        return s;
      }
      // wall material: dark and deeply saturated so the dots, daemons and
      // the player are the brightest things on screen; slabTop/slabBot only
      // give the hue, the lightness is set here (per-theme wallL/wallS)
      var hslT = hexToHsl(theme.slabTop), hslB = hexToHsl(theme.slabBot);
      var wL = theme.wallL || 1, wS = theme.wallS || 1;
      var wallHi = hslCss(hslT[0], Math.min(0.95, hslT[1] * 1.30 * wS), 0.40 * wL);
      var wallMid = hslCss(hslT[0], Math.min(0.95, hslT[1] * 1.40 * wS), 0.295 * wL);
      var wallLo = hslCss(hslB[0], Math.min(0.95, hslB[1] * 1.32 * wS), 0.20 * wL);
      var trimRGB = hexRgb(theme.trim);
      var hl = function (a) { return 'rgba(' + trimRGB[0] + ',' + trimRGB[1] + ',' + trimRGB[2] + ',' + a + ')'; };
      var isWall = function (c, r) { return self.solid(maze, c, r); };

      var pb = self.penBox(maze);

      /* ---- floor first: corridors are channels carved below the walls ---- */
      ctx.save();
      rr(ctx, MX - 6, MY - 6, MW + 12, MH + 12, 16);
      ctx.clip();
      for (var r2 = 0; r2 < ROWS; r2++) {
        for (var c2 = 0; c2 < COLS; c2++) {
          if (maze.grid[r2 * COLS + c2] === 1) continue;
          var fx = MX + c2 * T, fy = MY + r2 * T;
          ctx.fillStyle = mixHex(theme.floor, '#000000', 0.25);
          ctx.fillRect(fx, fy, T, T);
          var fg = ctx.createLinearGradient(fx, fy, fx, fy + T);
          fg.addColorStop(0, 'rgba(0,0,0,0.34)');
          fg.addColorStop(0.35, 'rgba(0,0,0,0)');
          fg.addColorStop(1, 'rgba(255,255,255,0.05)');
          ctx.fillStyle = fg;
          ctx.fillRect(fx, fy, T, T);
          ctx.strokeStyle = 'rgba(255,255,255,0.045)';
          ctx.lineWidth = 1;
          ctx.strokeRect(fx + 0.5, fy + 0.5, T - 1, T - 1);
          if (rng() < 0.14) {  // floor grit: tiny specks, different every tile
            ctx.fillStyle = 'rgba(255,255,255,0.05)';
            ctx.fillRect(fx + 6 + rng() * (T - 12), fy + 6 + rng() * (T - 12), 2, 2);
          }
          // overhang shadow: the lane under a wall lip falls into darkness
          if (isWall(c2, r2 - 1)) {
            var og = ctx.createLinearGradient(fx, fy, fx, fy + 18);
            og.addColorStop(0, 'rgba(0,0,0,0.62)');
            og.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = og;
            ctx.fillRect(fx, fy, T, 16);
          }
        }
      }
      ctx.fillStyle = noisePattern(ctx, rng, 13);
      ctx.fillRect(MX - 6, MY - 6, MW + 12, MH + 12);
      ctx.restore();

      /* ---- wall masses: solid material inside the outline, bevelled ---- */
      ctx.save();
      slabPath(ctx);
      ctx.save();
      ctx.clip();
      var wg = ctx.createLinearGradient(0, MY, 0, MY + MH);
      wg.addColorStop(0, wallHi);
      wg.addColorStop(0.55, wallMid);
      wg.addColorStop(1, wallLo);
      ctx.fillStyle = wg;
      ctx.fillRect(MX, MY, MW, MH);
      for (var r3 = 0; r3 < ROWS; r3++) {
        for (var c3 = 0; c3 < COLS; c3++) {
          if (slab[r3 * COLS + c3] !== 1) continue;
          var wx = MX + c3 * T, wy = MY + r3 * T, v3 = rng();
          var quiet = wdist[r3 * COLS + c3] >= 2;
          // subtle per-tile tone, kept inside the tile so neighbours still read
          // as one mass but no two blocks are identical
          ctx.fillStyle = v3 > 0.5 ? 'rgba(255,255,255,' + (0.02 + (v3 - 0.5) * 0.08).toFixed(3) + ')'
                                   : 'rgba(0,0,0,' + (0.03 + (0.5 - v3) * 0.10).toFixed(3) + ')';
          ctx.fillRect(wx, wy, T, T);
          if (quiet) ctx.globalAlpha = 0.35;
          wallMotif(ctx, rng, theme.scene, wx, wy, hl);
          if (!quiet) {
          if (v3 < 0.10) {   // pitted scratch
            ctx.fillStyle = 'rgba(0,0,0,0.16)';
            ctx.fillRect(wx + 4 + rng() * (T - 18), wy + 6 + rng() * (T - 12), 6 + rng() * 12, 2);
          } else if (v3 < 0.18) {  // machined vent slots
            ctx.fillStyle = 'rgba(0,0,0,0.22)';
            for (var vs = 0; vs < 3; vs++) ctx.fillRect(wx + 12, wy + 12 + vs * 9, T - 24, 3);
          } else if (v3 < 0.28) {  // rivet pair with lit tops
            ctx.fillStyle = 'rgba(0,0,0,0.30)';
            ctx.beginPath(); ctx.arc(wx + 12, wy + 14, 3, 0, OC.tau); ctx.fill();
            ctx.beginPath(); ctx.arc(wx + T - 12, wy + T - 14, 3, 0, OC.tau); ctx.fill();
            ctx.fillStyle = 'rgba(255,255,255,0.20)';
            ctx.beginPath(); ctx.arc(wx + 12, wy + 13, 2.2, 0, OC.tau); ctx.fill();
            ctx.beginPath(); ctx.arc(wx + T - 12, wy + T - 15, 2.2, 0, OC.tau); ctx.fill();
          }
          }
          if (quiet) ctx.globalAlpha = 1;
        }
      }
      // machined plate seams every 4 tiles, only across wall material
      ctx.lineWidth = 2;
      for (var sx = MX + 4 * T; sx < MX + MW; sx += 4 * T) {
        ctx.strokeStyle = 'rgba(0,0,0,0.35)';
        ctx.beginPath(); ctx.moveTo(sx, MY); ctx.lineTo(sx, MY + MH); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.10)';
        ctx.beginPath(); ctx.moveTo(sx + 2, MY); ctx.lineTo(sx + 2, MY + MH); ctx.stroke();
      }
      for (var sy = MY + 4 * T; sy < MY + MH; sy += 4 * T) {
        ctx.strokeStyle = 'rgba(0,0,0,0.35)';
        ctx.beginPath(); ctx.moveTo(MX, sy); ctx.lineTo(MX + MW, sy); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.10)';
        ctx.beginPath(); ctx.moveTo(MX, sy + 2); ctx.lineTo(MX + MW, sy + 2); ctx.stroke();
      }
      ctx.fillStyle = noisePattern(ctx, rng, 18);
      ctx.fillRect(MX, MY, MW, MH);
      ctx.restore();   // end wall-material clip

      /* ---- depth: on every face a wall turns toward a corridor, the lip is
         lit (top/left) or falls into a shaded side face (bottom/right), so
         the slab reads as a solid of real thickness from any angle ---- */
      ctx.save();
      slabPath(ctx);
      ctx.clip();
      for (var rd2 = 0; rd2 < ROWS; rd2++) {
        for (var cd2 = 0; cd2 < COLS; cd2++) {
          if (maze.grid[rd2 * COLS + cd2] !== 1) continue;
          var dx2 = MX + cd2 * T, dy2 = MY + rd2 * T, dg2;
          if (!isWall(cd2, rd2 - 1)) {          // top edge: lit band below the lip
            dg2 = ctx.createLinearGradient(0, dy2, 0, dy2 + 18);
            dg2.addColorStop(0, 'rgba(255,255,255,0.20)');
            dg2.addColorStop(1, 'rgba(255,255,255,0)');
            ctx.fillStyle = dg2; ctx.fillRect(dx2, dy2, T, 18);
          }
          if (!isWall(cd2, rd2 + 1)) {          // shaded side face toward a corridor below
            dg2 = ctx.createLinearGradient(0, dy2 + T, 0, dy2 + T - 22);
            dg2.addColorStop(0, 'rgba(0,0,0,0.44)');
            dg2.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = dg2; ctx.fillRect(dx2, dy2 + T - 22, T, 22);
          }
          if (!isWall(cd2 - 1, rd2)) {          // left lip catches the light
            dg2 = ctx.createLinearGradient(dx2, 0, dx2 + 12, 0);
            dg2.addColorStop(0, 'rgba(255,255,255,0.10)');
            dg2.addColorStop(1, 'rgba(255,255,255,0)');
            ctx.fillStyle = dg2; ctx.fillRect(dx2, dy2, 12, T);
          }
          if (!isWall(cd2 + 1, rd2)) {          // right face in shadow
            dg2 = ctx.createLinearGradient(dx2 + T, 0, dx2 + T - 14, 0);
            dg2.addColorStop(0, 'rgba(0,0,0,0.30)');
            dg2.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = dg2; ctx.fillRect(dx2 + T - 14, dy2, 14, T);
          }
        }
      }
      ctx.restore();

      /* ---- bevel: lit top-left lip, shaded bottom-right lip on every wall face ---- */
      function wallEdge(side, width, color) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        for (var r4 = 0; r4 < ROWS; r4++) {
          for (var c4 = 0; c4 < COLS; c4++) {
            if (maze.grid[r4 * COLS + c4] !== 1) continue;
            var bx = MX + c4 * T, by = MY + r4 * T;
            if (side === 'up' && !isWall(c4, r4 - 1)) { ctx.moveTo(bx, by + width / 2); ctx.lineTo(bx + T, by + width / 2); }
            if (side === 'down' && !isWall(c4, r4 + 1)) { ctx.moveTo(bx, by + T - width / 2); ctx.lineTo(bx + T, by + T - width / 2); }
            if (side === 'left' && !isWall(c4 - 1, r4)) { ctx.moveTo(bx + width / 2, by); ctx.lineTo(bx + width / 2, by + T); }
            if (side === 'right' && !isWall(c4 + 1, r4)) { ctx.moveTo(bx + T - width / 2, by); ctx.lineTo(bx + T - width / 2, by + T); }
          }
        }
        ctx.stroke();
      }
      wallEdge('down', 7, 'rgba(0,0,0,0.62)');
      wallEdge('right', 4, 'rgba(0,0,0,0.45)');
      wallEdge('up', 5, 'rgba(255,255,255,0.46)');
      wallEdge('up', 1.5, 'rgba(255,255,255,0.85)');
      wallEdge('left', 2.5, 'rgba(255,255,255,0.20)');

      // neon trim: inlaid light strip in the channel edge.  Clipped to the
      // wall mass so its glow never washes the corridor floor — the material
      // does the talking now, the neon is the accent
      function trimPass(width, color, blur) {
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        if (blur) { ctx.shadowColor = color; ctx.shadowBlur = blur; }
        ctx.beginPath();
        for (var r5 = 0; r5 < ROWS; r5++) {
          for (var c5 = 0; c5 < COLS; c5++) {
            if (maze.grid[r5 * COLS + c5] !== 1) continue;
            var tx = MX + c5 * T, ty = MY + r5 * T;
            if (!isWall(c5, r5 - 1)) { ctx.moveTo(tx, ty + 0.5); ctx.lineTo(tx + T, ty + 0.5); }
            if (!isWall(c5, r5 + 1)) { ctx.moveTo(tx, ty + T - 0.5); ctx.lineTo(tx + T, ty + T - 0.5); }
            if (!isWall(c5 - 1, r5)) { ctx.moveTo(tx + 0.5, ty); ctx.lineTo(tx + 0.5, ty + T); }
            if (!isWall(c5 + 1, r5)) { ctx.moveTo(tx + T - 0.5, ty); ctx.lineTo(tx + T - 0.5, ty + T); }
          }
        }
        ctx.stroke();
        ctx.restore();
      }
      ctx.save();
      slabPath(ctx);
      ctx.clip();
      trimPass(4 * K / 2, theme.slabEdge, 10);
      trimPass(1.6, 'rgba(255,255,255,0.75)', 5);
      ctx.restore();

      /* ---- the outline: a machined dark lip plus a neon rim where the board
         meets the scene, so the maze's silhouette reads from across the room ---- */
      var isOut = function (c, r) {
        return r >= 0 && r < ROWS && c >= 0 && c < COLS && shape.outside[r * COLS + c] === 1;
      };
      function outlinePass(width, color, blur) {
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.lineCap = 'butt';
        if (blur) { ctx.shadowColor = color; ctx.shadowBlur = blur; }
        ctx.beginPath();
        for (var r7 = 0; r7 < ROWS; r7++)
          for (var c7 = 0; c7 < COLS; c7++) {
            if (slab[r7 * COLS + c7] !== 1) continue;
            var ox = MX + c7 * T, oy = MY + r7 * T;
            if (isOut(c7, r7 - 1)) { ctx.moveTo(ox, oy + 0.5); ctx.lineTo(ox + T, oy + 0.5); }
            if (isOut(c7, r7 + 1)) { ctx.moveTo(ox, oy + T - 0.5); ctx.lineTo(ox + T, oy + T - 0.5); }
            if (isOut(c7 - 1, r7)) { ctx.moveTo(ox + 0.5, oy); ctx.lineTo(ox + 0.5, oy + T); }
            if (isOut(c7 + 1, r7)) { ctx.moveTo(ox + T - 0.5, oy); ctx.lineTo(ox + T - 0.5, oy + T); }
          }
        ctx.stroke();
        ctx.restore();
      }
      outlinePass(9, 'rgba(0,0,0,0.8)', 0);
      outlinePass(2.5, theme.slabEdge, 13);
      outlinePass(1, 'rgba(255,255,255,0.65)', 4);

      /* ---- daemon core: embedded in the slab, with conduits ---- */
      ctx.save();
      slabPath(ctx);
      ctx.clip();
      this.drawPenCore(ctx, maze, theme, rng);
      ctx.restore();

      /* warp tunnel mouths: clean nested chevrons pointing into the grid */
      ctx.save();
      ctx.shadowColor = theme.accent; ctx.shadowBlur = 10;
      for (var tr = 0; tr < maze.tunnels.length; tr++) {
        var ty = MY + maze.tunnels[tr] * T + T / 2;
        [[MX - 30, 1], [MX + MW + 30, -1]].forEach(function (m) {
          for (var k = -1; k <= 1; k++) {
            var ly = ty + k * 14;
            ctx.strokeStyle = theme.accent;
            ctx.globalAlpha = 0.4 + 0.2 * (1 - Math.abs(k));
            ctx.lineWidth = 2.6;
            ctx.beginPath();
            ctx.moveTo(m[0] - m[1] * 7, ly - 6);
            ctx.lineTo(m[0] + m[1] * 3, ly);
            ctx.lineTo(m[0] - m[1] * 7, ly + 6);
            ctx.stroke();
          }
        });
      }
      ctx.restore();

      /* ---- wall light-mask: the per-frame darkness spares the wall mass,
         only corridors sink into shadow — this is what makes them read as
         channels carved below the slab.  The pen housing keeps its dark. ---- */
      /* ---- wall light-mask: the per-frame darkness spares the board, only
         corridors and outside scene sink into shadow. ---- */
      var maskCv = document.createElement('canvas');
      maskCv.width = VW; maskCv.height = VH;
      var mc = maskCv.getContext('2d');
      mc.fillStyle = '#fff';
      mc.beginPath();
      for (var rm = 0; rm < ROWS; rm++) for (var cm = 0; cm < COLS; cm++) {
        if (slab[rm * COLS + cm] !== 1) continue;
        if (rm >= pb.r0 && rm <= pb.r1 && cm >= pb.c0 && cm <= pb.c1) continue;
        mc.rect(MX + cm * T, MY + rm * T, T, T);
      }
      mc.fill();
      cv.wallMask = maskCv;

      /* ---- mood + vignette ---- */
      ctx.fillStyle = theme.mood;
      ctx.fillRect(0, 0, VW, VH);
      var vg = ctx.createRadialGradient(VW / 2, VH / 2, VH * 0.62, VW / 2, VH / 2, VH * 0.98);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, 'rgba(0,0,0,0.48)');
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, VW, VH);
      return cv;
    },
      themeFor: function (maze) {
      var i = OC.MAZES.indexOf(maze.def);
      if (i < 0) i = 0;
      return OC.THEMES[i % OC.THEMES.length];
    },

    /* The maze's silhouette.  A wall piece is slab (board material) when it
       lies within 2 tiles of a corridor or of the daemon core; the rest is
       outside scene.  Pockets of outside cells that cannot reach the maze
       border are sealed back into slab so the board never grows holes. */
    slabGrid: function (maze) {
      var pen = this.penBox(maze);
      var slab = new Uint8Array(COLS * ROWS), out = new Uint8Array(COLS * ROWS);
      var c, r, i, dr, dc, nr, nc, near;
      for (r = 0; r < ROWS; r++) for (c = 0; c < COLS; c++) {
        i = r * COLS + c;
        if (maze.grid[i] !== 1) continue;
        if (r >= pen.r0 - 1 && r <= pen.r1 + 1 && c >= pen.c0 - 1 && c <= pen.c1 + 1) { slab[i] = 1; continue; }
        near = false;
        for (dr = -2; dr <= 2 && !near; dr++) for (dc = -2; dc <= 2; dc++) {
          nr = r + dr; nc = c + dc;
          if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) continue;
          if (maze.grid[nr * COLS + nc] === 0) { near = true; break; }
        }
        if (near) slab[i] = 1; else out[i] = 1;
      }
      // flood-fill outside from the rectangle edge; sealed pockets become slab
      var seen = new Uint8Array(COLS * ROWS), stack = [];
      var push = function (j) { if (out[j] && !seen[j]) { seen[j] = 1; stack.push(j); } };
      for (c = 0; c < COLS; c++) { push(c); push((ROWS - 1) * COLS + c); }
      for (r = 0; r < ROWS; r++) { push(r * COLS); push(r * COLS + COLS - 1); }
      while (stack.length) {
        var p = stack.pop(), pc = p % COLS, pr = (p - pc) / COLS;
        if (pc + 1 < COLS) push(p + 1);
        if (pc > 0) push(p - 1);
        if (pr + 1 < ROWS) push(p + COLS);
        if (pr > 0) push(p - COLS);
      }
      for (i = 0; i < COLS * ROWS; i++) if (out[i] && !seen[i]) { out[i] = 0; slab[i] = 1; }
      return { slab: slab, outside: out };
    },

    /* the bed the maze board lies on: the theme's scene far below, dark and
       slightly blurred (drawn big and dim), never confused with board */
    drawSceneBed: function (ctx, rng, theme, x, y, w, h) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      ctx.fillStyle = 'rgba(1,3,9,0.92)';
      ctx.fillRect(x, y, w, h);
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1.6, 1.6);
      ctx.translate(-x * 0.375, -y * 0.375);
      ctx.globalAlpha = 0.42;
      this.sceneMotifs(ctx, rng, theme.scene, x, y, w, h);
      ctx.restore();
      ctx.fillStyle = 'rgba(1,2,7,0.55)';
      ctx.fillRect(x, y, w, h);
      ctx.globalAlpha = 0.6;
      ctx.fillStyle = noisePattern(ctx, rng, 11);
      ctx.fillRect(x, y, w, h);
      ctx.globalAlpha = 1;
      ctx.restore();
    },

    /* themed scene motifs, reused by the margin panels and the maze bed */
    sceneMotifs: function (ctx, rng, scene, x0, y0, w, h) {
      var i, k;
      if (scene === 'circuit') {
        // PCB traces with vias and pads
        ctx.lineWidth = 2;
        for (i = 0; i < 26; i++) {
          var cx = x0 + 10 + rng() * (w - 20), cy = y0 + rng() * h;
          ctx.strokeStyle = 'rgba(70,230,255,' + (0.14 + rng() * 0.22).toFixed(3) + ')';
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          var steps = 2 + Math.floor(rng() * 3);
          for (k = 0; k < steps; k++) {
            if (k % 2 === 0) cx += (rng() - 0.5) * 90; else cy += (rng() - 0.3) * 120;
            ctx.lineTo(cx, cy);
          }
          ctx.stroke();
          ctx.fillStyle = 'rgba(110,240,255,0.35)';
          ctx.beginPath(); ctx.arc(cx, cy, 3, 0, OC.tau); ctx.fill();
          ctx.beginPath(); ctx.arc(x0 + 10 + rng() * (w - 20), y0 + rng() * h, 2, 0, OC.tau); ctx.fill();
        }
      } else if (scene === 'vents') {
        // heat-sink fins with furnace glow between them
        for (var vy = y0 + 8; vy < y0 + h; vy += 26) {
          ctx.fillStyle = 'rgba(255,110,40,' + (0.12 + rng() * 0.20).toFixed(3) + ')';
          ctx.fillRect(x0 + 6, vy + 10, w - 12, 5);
          ctx.fillStyle = 'rgba(20,8,6,0.9)';
          ctx.fillRect(x0 + 6, vy, w - 12, 9);
          ctx.fillStyle = 'rgba(255,200,150,0.05)';
          ctx.fillRect(x0 + 6, vy, w - 12, 2);
        }
      } else if (scene === 'buslanes') {
        // parallel data buses with travelling packets
        for (i = 0; i < 9; i++) {
          var bx = x0 + 14 + i * (w - 28) / 8;
          ctx.strokeStyle = 'rgba(80,255,180,0.30)';
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(bx, y0 + 8); ctx.lineTo(bx, y0 + h - 8); ctx.stroke();
          for (k = 0; k < 3; k++) {
            ctx.fillStyle = 'rgba(120,255,200,' + (0.18 + rng() * 0.3).toFixed(3) + ')';
            ctx.fillRect(bx - 3, y0 + rng() * h, 6, 14 + rng() * 18);
          }
        }
      } else if (scene === 'rings') {
        // concentric ring buffers
        for (i = 0; i < 7; i++) {
          var rx = x0 + w / 2, ry = y0 + h * (0.15 + rng() * 0.7);
          var rad = 26 + rng() * (w / 2 - 8);
          ctx.strokeStyle = 'rgba(200,130,255,' + (0.14 + rng() * 0.22).toFixed(3) + ')';
          ctx.lineWidth = 2 + rng() * 3;
          ctx.beginPath();
          ctx.arc(rx, ry, rad, rng() * 6.28, rng() * 6.28 + 3.6);
          ctx.stroke();
        }
      } else if (scene === 'strata') {
        // compressed memory strata with hairline cracks
        for (var sy2 = y0; sy2 < y0 + h; sy2 += 18 + rng() * 20) {
          ctx.fillStyle = 'rgba(130,170,255,' + (0.07 + rng() * 0.12).toFixed(3) + ')';
          ctx.fillRect(x0 + 4, sy2, w - 8, 10 + rng() * 14);
          ctx.strokeStyle = 'rgba(0,0,0,0.5)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          var kx = x0 + 8 + rng() * (w - 16);
          ctx.moveTo(kx, sy2);
          ctx.lineTo(kx + (rng() - 0.5) * 14, sy2 + 16);
          ctx.stroke();
        }
      } else { // 'core'
        // radial spokes and hex plates of the root core
        var ccx = x0 + w / 2, ccy = y0 + h / 2;
        for (i = 0; i < 14; i++) {
          var a0 = i * OC.tau / 14 + rng() * 0.2;
          ctx.strokeStyle = 'rgba(255,210,100,' + (0.14 + rng() * 0.20).toFixed(3) + ')';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(ccx + Math.cos(a0) * 30, ccy + Math.sin(a0) * 30);
          ctx.lineTo(ccx + Math.cos(a0) * (w * 0.9), ccy + Math.sin(a0) * (h * 0.52));
          ctx.stroke();
        }
        for (i = 0; i < 10; i++) {
          var hx = x0 + 14 + rng() * (w - 28), hy = y0 + 14 + rng() * (h - 28), hs = 8 + rng() * 12;
          ctx.strokeStyle = 'rgba(255,230,150,0.14)';
          ctx.beginPath();
          for (k = 0; k < 6; k++) {
            var a1 = k * OC.tau / 6 + 0.5;
            ctx[k ? 'lineTo' : 'moveTo'](hx + Math.cos(a1) * hs, hy + Math.sin(a1) * hs);
          }
          ctx.closePath(); ctx.stroke();
        }
      }
    },

    /* themed machinery in the margins: never flat black, always on-theme.
       innerX is the panel edge facing the maze — it gets a lit conduit so
       the scene is clearly a different substance than the wall mass. */
    drawSceneMargin: function (ctx, rng, theme, x0, y0, w, h, innerX) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x0, y0, w, h);
      ctx.clip();

      // deep void behind the machine: clearly darker than the wall masses
      rr(ctx, x0, y0, w, h, 14);
      var p = ctx.createLinearGradient(x0, y0, x0 + w, y0 + h);
      p.addColorStop(0, 'rgba(0,0,0,0.30)');
      p.addColorStop(1, 'rgba(0,0,0,0.55)');
      ctx.fillStyle = 'rgba(3,6,14,0.82)';
      ctx.fill();
      ctx.fillStyle = p;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.10)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      this.sceneMotifs(ctx, rng, theme.scene, x0, y0, w, h);

      // the scene sits behind and below the slab: dim the whole thing so it
      // never competes with the lit wall material in front
      ctx.fillStyle = 'rgba(2,4,11,0.42)';
      ctx.fillRect(x0, y0, w, h);

      /* machined frame — identical on both sides: double border with lit
         inner edge, corner bolts and header notches at the top */
      ctx.strokeStyle = 'rgba(0,0,0,0.65)';
      ctx.lineWidth = 5;
      rr(ctx, x0 + 2.5, y0 + 2.5, w - 5, h - 5, 12);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.20)';
      ctx.lineWidth = 2;
      rr(ctx, x0 + 6, y0 + 6, w - 12, h - 12, 9);
      ctx.stroke();
      ctx.strokeStyle = OC.rgba(hexRgb(theme.accent), 0.55);
      ctx.lineWidth = 1;
      rr(ctx, x0 + 9.5, y0 + 9.5, w - 19, h - 19, 7);
      ctx.stroke();
      [[x0 + 16, y0 + 16], [x0 + w - 16, y0 + 16],
       [x0 + 16, y0 + h - 16], [x0 + w - 16, y0 + h - 16]].forEach(function (b) {
        ctx.fillStyle = 'rgba(0,0,0,0.7)';
        ctx.beginPath(); ctx.arc(b[0], b[1], 4.5, 0, OC.tau); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.30)';
        ctx.beginPath(); ctx.arc(b[0] - 1, b[1] - 1.2, 3, 0, OC.tau); ctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.fillRect(b[0] - 2.4, b[1] - 0.7, 4.8, 1.4);
      });

      // status LEDs scattered down both margins
      for (var i = 0; i < 16; i++) {
        var lx = x0 + 8 + rng() * (w - 16), ly = y0 + 10 + rng() * (h - 20);
        ctx.fillStyle = rng() < 0.6 ? theme.accent : '#ffffff';
        ctx.globalAlpha = 0.35;
        ctx.fillStyle = theme.accent;
        ctx.shadowColor = theme.accent; ctx.shadowBlur = 6;
        ctx.fillRect(lx, ly, 5, 2.5);
        ctx.shadowBlur = 0;
        ctx.globalAlpha = 1;
      }
      // lit conduit along the edge facing the maze: scene ends, machine begins
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      var dirIn = innerX === x0 ? 1 : -1;   // which way the maze lies
      var cg2 = ctx.createLinearGradient(innerX, 0, innerX + dirIn * 34, 0);
      cg2.addColorStop(0, 'rgba(0,0,0,0)');
      cg2.addColorStop(1, theme.accent);
      ctx.globalAlpha = 0.10;
      ctx.fillStyle = cg2;
      ctx.fillRect(Math.min(innerX, innerX + dirIn * 34), y0, 34, h);
      ctx.globalAlpha = 0.5;
      ctx.strokeStyle = theme.accent;
      ctx.lineWidth = 2;
      ctx.shadowColor = theme.accent;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.moveTo(innerX + dirIn, y0 + 6);
      ctx.lineTo(innerX + dirIn, y0 + h - 6);
      ctx.stroke();
      ctx.restore();
      // grain
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = noisePattern(ctx, rng, 14);
      ctx.fillRect(x0, y0, w, h);
      ctx.globalAlpha = 1;
      ctx.restore();
    },

    /* the daemon pen, built into the maze's wall mass: an armoured core with
       conduits running through the slab to it, and its gates facing the maze */
    drawPenCore: function (ctx, maze, theme, rng) {
      var MX = OC.MAZE_X, MY = OC.MAZE_Y;
      var box = this.penBox(maze);
      var x = MX + box.c0 * T, y = MY + box.r0 * T;
      var w = (box.c1 - box.c0 + 1) * T, h = (box.r1 - box.r0 + 1) * T;
      var cx = x + w / 2, cy = y + h / 2;

      // conduits: power lines that visibly feed the core through the slab
      ctx.save();
      ctx.strokeStyle = theme.accent;
      ctx.globalAlpha = 0.22;
      ctx.lineWidth = 4;
      var dirs = [[-1, 0], [1, 0], [0, 1]];
      for (var dI = 0; dI < dirs.length; dI++) {
        var d = dirs[dI];
        var exX = d[0] < 0 ? 40 : d[0] > 0 ? OC.MAZE_X + COLS * T - 40 : cx + (rng() - 0.5) * w;
        var exY = d[1] > 0 ? OC.MAZE_Y + ROWS * T - 40 : cy + (rng() - 0.5) * h;
        ctx.beginPath();
        ctx.moveTo(cx + d[0] * w * 0.2, cy + d[1] * h * 0.2);
        ctx.lineTo(exX, exY);
        ctx.stroke();
        ctx.globalAlpha = 0.35;
        for (var t2 = 0.2; t2 < 0.95; t2 += 0.18) {
          var tX = cx + d[0] * w * 0.2 + (exX - cx - d[0] * w * 0.2) * t2;
          var tY = cy + d[1] * h * 0.2 + (exY - cy - d[1] * h * 0.2) * t2;
          ctx.beginPath(); ctx.arc(tX, tY, 3, 0, OC.tau); ctx.stroke();
        }
        ctx.globalAlpha = 0.22;
      }
      ctx.restore();

      // the core housing
      ctx.save();
      rr(ctx, x + 6, y + 6, w - 12, h - 12, 10);
      var cg = ctx.createLinearGradient(x, y, x, y + h);
      cg.addColorStop(0, '#160822');
      cg.addColorStop(1, '#05020a');
      ctx.fillStyle = cg;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,94,168,0.85)';
      ctx.lineWidth = 2.5;
      ctx.shadowColor = 'rgba(255,94,168,0.9)';
      ctx.shadowBlur = 14;
      ctx.stroke();
      ctx.shadowBlur = 0;
      // inner hatch + brackets
      ctx.strokeStyle = 'rgba(255,94,168,0.16)';
      ctx.lineWidth = 1.5;
      for (var hy = y + 12; hy < y + h - 10; hy += 9) {
        ctx.beginPath(); ctx.moveTo(x + 12, hy); ctx.lineTo(x + w - 12, hy); ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 3;
      var B = 14;
      [[x + 10, y + 10, 1, 1], [x + w - 10, y + 10, -1, 1], [x + 10, y + h - 10, 1, -1], [x + w - 10, y + h - 10, -1, -1]].forEach(function (b) {
        ctx.beginPath();
        ctx.moveTo(b[0] + b[2] * B, b[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.lineTo(b[0], b[1] + b[3] * B);
        ctx.stroke();
      });
      ctx.restore();

      /* the name is engraved on the core itself: a plate on the housing wall
         opposite the gates, inside the wall mass — it can never cover a
         corridor, and parked daemons (inside the hatch) never cover it */
      ctx.save();
      var gRow = maze.gates.length ? maze.gates[0].r : box.r0;
      var band = gRow < box.r0 ? box.r1 + 1 : box.r0 - 1;
      var px0 = x + 14, py0 = MY + band * T + 9, pw = w - 28, ph = T - 18;
      rr(ctx, px0, py0, pw, ph, 6);
      var pg = ctx.createLinearGradient(0, py0, 0, py0 + ph);
      pg.addColorStop(0, '#1a0b26');
      pg.addColorStop(1, '#0a0414');
      ctx.fillStyle = pg;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,94,168,0.55)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.10)';
      ctx.lineWidth = 1;
      rr(ctx, px0 + 3, py0 + 3, pw - 6, ph - 6, 4);
      ctx.stroke();
      ctx.restore();
      root.OC.Font.draw(ctx, 'DAEMON CORE', cx, py0 + ph / 2 - 6,
        { scale: 2, align: 'center', color: '#ffc3dd' });

      // gates
      ctx.save();
      ctx.fillStyle = '#ff5ea8';
      ctx.shadowColor = '#ff5ea8'; ctx.shadowBlur = 14;
      for (var g = 0; g < maze.gates.length; g++) {
        var gt = maze.gates[g];
        ctx.fillRect(MX + gt.c * T + 3, MY + gt.r * T + T / 2 - 3, T - 6, 6);
      }
      ctx.restore();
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
        case 'settings': this.renderSettings(ctx); break;
        case 'howto': this.renderHowto(ctx); break;
        case 'scores': this.renderScores(ctx); break;
        case 'ready': this.renderReady(ctx); break;
        case 'play': this.renderWorld(ctx, this.sim, this.mazeLayer, 1, true); this.renderHUD(ctx); this.renderPlayIntro(ctx); break;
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
      this.renderWipe(ctx);
    },

    /* transition wipe: theme-coloured bars slide off the new screen */
    renderWipe: function (ctx) {
      if (this.wipe <= 0) return;
      var t = this.wipe / 0.55;
      if (t >= 1) return;
      var theme = (this.sim && this.sim.cfg.theme) || OC.THEMES[0];
      var bars = 13, bw = Math.ceil(VW / bars);
      ctx.save();
      for (var i = 0; i < bars; i++) {
        var local = OC.clamp((t - (i / bars) * 0.42) / 0.58, 0, 1);
        if (local <= 0) {
          ctx.globalAlpha = 1;
          ctx.fillStyle = theme.slabBot;
          ctx.fillRect(i * bw, 0, bw + 1, VH);
          continue;
        }
        var e = OC.easeOutCubic(local);
        var dir = i % 2 ? -1 : 1;
        ctx.globalAlpha = 1 - local * 0.4;
        ctx.fillStyle = theme.slabBot;
        var y0 = dir * e * (VH + 60);
        ctx.fillRect(i * bw, y0, bw + 1, VH);
        // lit leading edge so the wipe reads as machined shutters, not glitches
        ctx.globalAlpha = (1 - local) * 0.9;
        ctx.fillStyle = theme.slabEdge;
        ctx.fillRect(i * bw, y0 + (dir < 0 ? VH - 2 : 0), bw + 1, 2);
      }
      ctx.restore();
    },

    /* ambient darkness that the player's own light punches through */
    drawLightmap: function (ctx, sim, alpha, showPlayer, layer) {
      if (!this.lightCv) {
        this.lightCv = document.createElement('canvas');
        this.lightCv.width = VW; this.lightCv.height = VH;
      }
      var l = this.lightCv.getContext('2d');
      l.setTransform(1, 0, 0, 1, 0, 0);
      l.clearRect(0, 0, VW, VH);
      l.globalCompositeOperation = 'source-over';
      l.fillStyle = 'rgba(2,4,12,0.55)';
      l.fillRect(OC.MAZE_X - 4, OC.MAZE_Y - 4, COLS * T + 8, ROWS * T + 8);
      l.globalCompositeOperation = 'destination-out';
      // the wall mass keeps most of its own light: only corridors sink
      // into shadow, so a glance reads channels carved below the slab
      if (layer && layer.wallMask) {
        l.globalAlpha = 0.85;
        l.drawImage(layer.wallMask, 0, 0);
        l.globalAlpha = 1;
      }
      var hole = function (x, y, r, strength) {
        var g = l.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, 'rgba(0,0,0,' + strength + ')');
        g.addColorStop(0.55, 'rgba(0,0,0,' + strength * 0.55 + ')');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        l.fillStyle = g;
        l.fillRect(x - r, y - r, r * 2, r * 2);
      };
      var i;
      if (showPlayer) hole(this.px(sim.player.x), this.py(sim.player.y), T * 3.6, 0.96);
      for (i = 0; i < sim.daemons.length; i++) {
        var d = sim.daemons[i];
        if (d.state === 'home') continue;
        hole(this.px(d.x), this.py(d.y), T * 1.5, 0.8);
      }
      // power cells and drops shine through the dark
      for (var r = 0; r < ROWS; r++) {
        for (var c = 0; c < COLS; c++) {
          if (sim.maze.pellet[r * COLS + c] === 2) hole(OC.tileCenterX(c), OC.tileCenterY(r), T * 1.1, 0.7);
        }
      }
      if (sim.drop) hole(this.px(sim.drop.c), this.py(sim.drop.r), T * 1.2, 0.75);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.drawImage(this.lightCv, 0, 0);
      ctx.restore();
    },

    /* coloured additive light around the movers */
    drawGlows: function (ctx, sim, alpha) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      var i, x, y, r, col;
      x = this.px(sim.player.x); y = this.py(sim.player.y);
      col = sim.player.boosting ? [61, 242, 255] : [150, 255, 90];
      r = T * (sim.player.boosting ? 2.6 : 1.9);
      var g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, OC.rgba(col[0], col[1], col[2], 0.22 * alpha));
      g.addColorStop(1, OC.rgba(col[0], col[1], col[2], 0));
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
      for (i = 0; i < sim.daemons.length; i++) {
        var d = sim.daemons[i];
        if (d.state === 'home') continue;
        x = this.px(d.x); y = this.py(d.y);
        var c = sim.frightT > 0 && d.state !== 'eyes' ? [62, 166, 255] : d.def.color;
        r = T * 1.6;
        var g2 = ctx.createRadialGradient(x, y, 0, x, y, r);
        g2.addColorStop(0, OC.rgba(c[0], c[1], c[2], 0.16 * alpha));
        g2.addColorStop(1, OC.rgba(c[0], c[1], c[2], 0));
        ctx.fillStyle = g2;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
      ctx.restore();
    },

    renderWorld: function (ctx, sim, layer, alpha, showPlayer) {
      var maze = sim.maze, theme = sim.cfg.theme;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(OC.shake.x, OC.shake.y);
      ctx.drawImage(layer, 0, 0);

      // light: the corridors near you are lit, far lanes fall into shadow
      this.drawLightmap(ctx, sim, alpha, showPlayer, layer);

      // pellets twinkle in their theme colour — drawn above the darkness so
      // they stay the brightest small things in the corridors
      this.drawPellets(ctx, maze, theme, alpha);
      ctx.shadowBlur = 0;

      // data drop
      if (sim.drop) {
        var dr = sim.drop;
        var bob = Math.sin(this.time * 5) * 3 * K;
        var fade = dr.t < 1.6 ? (Math.sin(dr.t * 14) > 0 ? 0.35 : 1) : 1;
        ctx.save();
        ctx.globalAlpha = alpha * fade;
        ctx.translate(this.px(dr.c), this.py(dr.r) + bob);
        ctx.shadowColor = C.amber; ctx.shadowBlur = 20 * K;
        ctx.fillStyle = '#ff9d3e'; ctx.fillRect(-11 * K, -11 * K, 22 * K, 22 * K);
        ctx.fillStyle = C.amber; ctx.fillRect(-6 * K, -6 * K, 12 * K, 12 * K);
        ctx.fillStyle = '#fff'; ctx.fillRect(-2.5 * K, -2.5 * K, 5 * K, 5 * K);
        ctx.restore();
      }

      // trails: where each walker has been in the last half second
      var i;
      for (i = 0; i < sim.daemons.length; i++) this.drawTrail(ctx, sim.daemons[i], alpha);
      if (showPlayer) this.drawTrail(ctx, sim.player, alpha * 0.8);

      this.drawGlows(ctx, sim, alpha);
      for (i = 0; i < sim.daemons.length; i++) this.drawDaemon(ctx, sim.daemons[i], alpha, sim);
      this.drawPenLabel(ctx, sim);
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
        F.draw(ctx, pp.text, pp.x, pp.y, { scale: 2.4, color: pp.color, align: 'center', glow: 10, shadow: 'rgba(0,0,0,0.8)' });
        ctx.restore();
      }
    },

    /* one cached glow sprite per theme: a bright core with a wide soft
       halo, drawn additively so corridors of bits read as lights, not pixels */
    dotSprite: function (theme) {
      this._dotSprites = this._dotSprites || {};
      if (this._dotSprites[theme.label]) return this._dotSprites[theme.label];
      var cv = document.createElement('canvas');
      cv.width = cv.height = 26;
      var g2 = cv.getContext('2d');
      var h = theme.dot.slice(1);
      var dr = parseInt(h.slice(0, 2), 16), dg = parseInt(h.slice(2, 4), 16), db = parseInt(h.slice(4, 6), 16);
      // a pellet is a solid ~10 px grain with only a small glow halo: clearly
      // smaller than the wall between corridors, and small next to a pulse cell
      var grd = g2.createRadialGradient(13, 13, 0, 13, 13, 13);
      grd.addColorStop(0, 'rgba(255,255,255,1)');
      grd.addColorStop(0.22, 'rgba(255,255,255,0.95)');
      grd.addColorStop(0.40, 'rgba(' + dr + ',' + dg + ',' + db + ',0.90)');
      grd.addColorStop(0.62, 'rgba(' + dr + ',' + dg + ',' + db + ',0.30)');
      grd.addColorStop(1, 'rgba(' + dr + ',' + dg + ',' + db + ',0)');
      g2.fillStyle = grd;
      g2.fillRect(0, 0, 26, 26);
      this._dotSprites[theme.label] = cv;
      return cv;
    },

    drawPellets: function (ctx, maze, theme, alpha) {
      var spr = this.dotSprite(theme);
      var r, c, p, x, y;
      // dots: bright cores with a soft glow, gently twinkling
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (r = 0; r < ROWS; r++) {
        for (c = 0; c < COLS; c++) {
          p = maze.pellet[r * COLS + c];
          if (p !== 1) continue;
          x = OC.tileCenterX(c); y = OC.tileCenterY(r);
          var tw = 0.5 + 0.5 * Math.sin(this.time * 4 + (c * 31 + r * 17));
          ctx.globalAlpha = alpha * (0.93 + 0.07 * tw);
          ctx.drawImage(spr, x - 13, y - 13);
        }
      }
      // pulse cells: the special things — big additive bloom, spinning core,
      // double breathing ring
      for (r = 0; r < ROWS; r++) {
        for (c = 0; c < COLS; c++) {
          p = maze.pellet[r * COLS + c];
          if (p !== 2) continue;
          x = OC.tileCenterX(c); y = OC.tileCenterY(r);
          var pulse = 0.5 + 0.5 * Math.sin(this.time * 5.5 + (c + r) * 0.9);
          var gr = T * (1.15 + 0.35 * pulse);
          var gg = ctx.createRadialGradient(x, y, 0, x, y, gr);
          gg.addColorStop(0, 'rgba(255,255,255,' + (0.55 + 0.3 * pulse) + ')');
          gg.addColorStop(0.25, 'rgba(255,122,217,' + (0.5 + 0.25 * pulse) + ')');
          gg.addColorStop(1, 'rgba(255,122,217,0)');
          ctx.globalAlpha = alpha;
          ctx.fillStyle = gg;
          ctx.fillRect(x - gr, y - gr, gr * 2, gr * 2);
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(this.time * 1.6);
          ctx.fillStyle = '#ff7ad9';
          for (var sI = 0; sI < 2; sI++) {
            ctx.rotate(Math.PI);
            ctx.beginPath();
            var rr2 = (8.5 + pulse * 2) * K;
            ctx.moveTo(0, -rr2); ctx.lineTo(rr2 * 0.87, rr2 * 0.5); ctx.lineTo(-rr2 * 0.87, rr2 * 0.5);
            ctx.closePath(); ctx.fill();
          }
          ctx.restore();
          ctx.strokeStyle = 'rgba(255,255,255,' + (0.5 + 0.5 * pulse) + ')';
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(x, y, (9 + pulse * 4) * K, 0, OC.tau); ctx.stroke();
          ctx.strokeStyle = 'rgba(255,122,217,0.5)';
          ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.arc(x, y, (14 - pulse * 3) * K, 0, OC.tau); ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath(); ctx.arc(x, y, (3.4 + pulse * 1.2) * K, 0, OC.tau); ctx.fill();
          ctx.globalAlpha = alpha;
        }
      }
      ctx.restore();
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
        ctx.globalAlpha = alpha * a * 0.30;
        var s = (2.6 + a * 2.6) * K;
        ctx.fillRect(this.px(t.x) - s / 2, this.py(t.y) - s / 2, s, s);
      }
      ctx.restore();
    },

    /* the process: a wedge of living light with a bob, a squash on every turn
       and sparks when it overclocks */
    drawPlayer: function (ctx, p, alpha) {
      ctx.save();
      ctx.globalAlpha = alpha;
      var bob = Math.sin(this.time * 5.2) * 1.6;
      ctx.translate(this.px(p.x), this.py(p.y) + bob);
      var ang = { up: -Math.PI / 2, down: Math.PI / 2, left: Math.PI, right: 0, none: 0 }[p.dir] || 0;
      if (this.state === 'dying') { ctx.rotate(this.stateT * 9); ang = 0; }
      else ctx.rotate(ang);
      var sq = p.lastTurn ? Math.max(0, 1 - (this.time - p.lastTurn) / 0.18) : 0;
      ctx.scale(1 + sq * 0.22, 1 - sq * 0.22);
      var R = T * 0.44;
      var moving = p.blocked || this.state === 'dying';
      var open = this.state === 'dying' ? 0.05 : (moving ? 0.2 : 0.16 + 0.3 * Math.abs(Math.sin(this.time * 14)));
      if (p.boosting) { ctx.shadowColor = C.cyan; ctx.shadowBlur = 34; }
      else { ctx.shadowColor = C.lime; ctx.shadowBlur = 20; }
      var grad = ctx.createLinearGradient(-R, 0, R, 0);
      grad.addColorStop(0, p.boosting ? C.cyan : C.lime);
      grad.addColorStop(1, '#ffffff');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, R, open * Math.PI, OC.tau - open * Math.PI);
      ctx.closePath();
      ctx.fill();
      // inner core highlight so it is not a flat wedge
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath();
      ctx.arc(-R * 0.15, -R * 0.25, R * 0.28, 0, OC.tau);
      ctx.fill();
      if (p.boosting) {
        ctx.globalAlpha = alpha * 0.6;
        ctx.fillStyle = C.cyan;
        for (var i = 0; i < 5; i++) {
          ctx.fillRect(-R - 6 - i * 9 * K / 2, -1.5 + Math.sin(this.time * 30 + i) * 4, 7, 3);
        }
      }
      ctx.restore();
    },

    /* the name lives on the core housing itself now (engraved plate in the
       static layer, see drawPenCore) — no floating plate over the maze */
    drawPenLabel: function (ctx, sim) {},

    drawDaemon: function (ctx, d, alpha, simOpt) {
      var sim = simOpt || this.sim;
      var fright = sim.frightT > 0 && (d.state === 'out' || d.state === 'leaving');
      var eyes = d.state === 'eyes';
      var body = d.def.color;
      ctx.save();
      ctx.globalAlpha = alpha * (d.state === 'home' ? 0.75 : 1);
      var bob = { sentinel: 1.2, phantom: 3.4, stalker: 0.7, drifter: 2.6, warden: 1.8 }[d.type] || 1.5;
      var ph = d.idx * 1.7;
      ctx.translate(this.px(d.x), this.py(d.y) + Math.sin(this.time * 4.4 + ph) * bob);
      var R = T * 0.42;
      var ang = { up: -Math.PI / 2, down: Math.PI / 2, left: Math.PI, right: 0, none: 0 }[d.dir] || 0;
      var sq = d.slowT > 0 ? d.slowT / (sim.cfg.cornerSlowTime || 0.18) : 0;   // squash on turns
      ctx.rotate(ang);
      ctx.scale(1 + sq * 0.16, 1 - sq * 0.16);
      ctx.rotate(-ang);

      if (!eyes) {
        var col = OC.rgba(body[0], body[1], body[2], 1);
        if (fright) col = (sim.frightT < 2 && Math.sin(this.time * 18) > 0) ? '#ffffff' : '#3ea6ff';
        ctx.fillStyle = col;
        ctx.shadowColor = fright ? '#3ea6ff' : OC.rgba(body[0], body[1], body[2], 0.9);
        ctx.shadowBlur = 20;
        this.daemonShape(ctx, d, R, this.time, fright);

        // intent ring: warm while hunting, cool while wandering, white on flip
        ctx.shadowBlur = 0;
        if (!fright) {
          var ring = d.phase === 'hunt' ? 'rgba(255,120,80,' : 'rgba(90,180,255,';
          ctx.strokeStyle = ring + (d.state === 'out' ? 0.6 : 0.25) + ')';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.arc(0, 0, R + 7, 0, OC.tau);
          ctx.stroke();
        }
        if (d.flipT > 0) {
          ctx.strokeStyle = 'rgba(255,255,255,' + (d.flipT / 0.55) * 0.8 + ')';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(0, 0, R + 6 + (0.55 - d.flipT) * 50, 0, OC.tau);
          ctx.stroke();
        }
        // where it means to go: a short line of dots ahead of it
        if (d.state === 'out' && !fright) {
          var v = OC.dirVec[d.dir] || OC.dirVec.none;
          ctx.fillStyle = OC.rgba(body[0], body[1], body[2], 0.6);
          for (var k2 = 1; k2 <= 2; k2++) {
            var ds = (R + 8 + k2 * 9);
            ctx.fillRect(v[0] * ds - 2.4, v[1] * ds - 2.4, 4.8, 4.8);
          }
        }
      }

      // big eyes that read the heading
      var v2 = OC.dirVec[d.dir] || OC.dirVec.left;
      var ex = v2[0] * 4, ey = v2[1] * 4;
      var perp = [-v2[1], v2[0]];
      ctx.shadowBlur = 0;
      [-1, 1].forEach(function (s) {
        ctx.fillStyle = '#f4fbff';
        ctx.beginPath();
        ctx.ellipse(perp[0] * s * 7 + ex * 0.6, perp[1] * s * 7 + ey * 0.6, 6, 7, 0, 0, OC.tau);
        ctx.fill();
        ctx.fillStyle = eyes ? '#2a4a7a' : (fright ? '#0a1030' : '#0a1030');
        ctx.beginPath();
        ctx.arc(perp[0] * s * 7 + ex, perp[1] * s * 7 + ey, 3, 0, OC.tau);
        ctx.fill();
      });
      if (fright) {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1.6;
        ctx.globalAlpha = alpha * 0.35;
        for (var k = 0; k < 4; k++) {
          var a1 = this.time * 7 + k * 1.7;
          ctx.strokeRect(Math.cos(a1) * R * 1.35 - 2, Math.sin(a1) * R * 1.35 - 2, 4, 4);
        }
      }
      ctx.restore();
    },

    daemonShape: function (ctx, d, R, time, fright) {
      var key = SHAPE[d.type] || 'sentinel';
      var jit = fright ? Math.sin(time * 30) * 2 : 0;
      ctx.beginPath();
      var i, a;
      switch (key) {
        case 'sentinel': // a spearhead that always charges straight at you
          ctx.moveTo(R * 1.05, 0);
          ctx.lineTo(-R * 0.6, -R * (0.95 + 0.08 * Math.sin(time * 9)));
          ctx.lineTo(-R * 0.2, -R * 0.3);
          ctx.lineTo(-R * 0.75, 0);
          ctx.lineTo(-R * 0.2, R * 0.3);
          ctx.lineTo(-R * 0.6, R * (0.95 + 0.08 * Math.sin(time * 9 + 2)));
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.5)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(R * 0.45, 0); ctx.lineTo(R * (1.15 + 0.12 * Math.sin(time * 12)), 0);
          ctx.stroke();
          break;
        case 'phantom': // a ghost with a rippling skirt that cuts you off
          ctx.arc(0, -R * 0.15, R * 0.95, Math.PI, 0);
          var n = 7, wob = time * 8 + d.idx;
          for (i = 0; i <= n; i++) {
            var xx = R * 0.95 - i * (R * 1.9 / n);
            var yy = R * 0.75 + Math.sin(wob + i * 1.5) * (R * 0.16) + jit * 0.4;
            ctx.lineTo(xx, yy);
          }
          ctx.closePath();
          ctx.fill();
          break;
        case 'captain': // the stalker: an armored hex with a slow scan ring
          for (i = 0; i < 6; i++) {
            a = -Math.PI / 2 + i * OC.tau / 6;
            ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * (R + jit * (i % 2)), Math.sin(a) * (R + jit * (i % 2)));
          }
          ctx.closePath();
          ctx.fill();
          ctx.save();
          ctx.rotate(time * 1.4);
          ctx.strokeStyle = 'rgba(255,255,255,0.45)';
          ctx.setLineDash([6, 8]);
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(0, 0, R * 1.28, 0, OC.tau); ctx.stroke();
          ctx.restore();
          break;
        case 'drone': // the drifter: a roaming orb with unpredictable moons
          ctx.arc(0, 0, R * 0.82, 0, OC.tau);
          ctx.closePath();
          ctx.fill();
          for (i = 0; i < 2; i++) {
            var ma = time * (2.4 + d.idx * 0.5) + i * OC.tau / 2;
            ctx.beginPath();
            ctx.arc(Math.cos(ma) * R * 1.3, Math.sin(ma) * R * 1.3, 4.5, 0, OC.tau);
            ctx.fill();
          }
          break;
        default: // warden: a pentagon with a radar sweep, always behind you
          for (i = 0; i < 5; i++) {
            a = -Math.PI / 2 + i * OC.tau / 5;
            ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * R, Math.sin(a) * R);
          }
          ctx.closePath();
          ctx.fill();
          var sa = time * 2.2 + d.idx;
          ctx.save();
          ctx.rotate(sa);
          var sg = ctx.createLinearGradient(0, 0, R * 1.5, 0);
          sg.addColorStop(0, 'rgba(255,255,255,0.5)');
          sg.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.strokeStyle = sg;
          ctx.lineWidth = 3;
          ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(R * 1.5, 0); ctx.stroke();
          ctx.restore();
      }
    },

    /* ======================================================================
       HUD — large, in the side margins of the maze.  Left: score, lives and
       the crew board.  Right: grid name, purge progress, overclock, fright.
       ====================================================================== */
    /* both side panels share one layout: label at scale 3, a machined
       divider, content, and identical section rhythm top to bottom */
    hudSection: function (ctx, label, x, y, w, alignRight) {
      F.draw(ctx, label, x, y, { scale: 3, align: alignRight ? 'right' : 'left', color: C.ink });
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(x - w, y + 26, w, 2);
      ctx.fillStyle = 'rgba(255,255,255,0.10)';
      ctx.fillRect(x - w, y + 28, w, 1);
      ctx.restore();
    },
    hudSectionL: function (ctx, label, x, y, w) {
      F.draw(ctx, label, x, y, { scale: 3, color: C.ink });
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(x, y + 26, w, 2);
      ctx.fillStyle = 'rgba(255,255,255,0.10)';
      ctx.fillRect(x, y + 28, w, 1);
      ctx.restore();
    },

    renderHUD: function (ctx) {
      var sim = this.sim, cfg = sim.cfg, theme = cfg.theme;
      var LW0 = 28, RX = VW - 28;          // left text edge / right text edge
      var LW = 204, MW = 204;              // panel content widths (identical)

      /* ================= left panel ================= */
      this.hudSectionL(ctx, 'SCORE', LW0, 36, LW);
      F.draw(ctx, String(this.score), LW0, 84, { scale: 5, color: C.paper, glow: 8 });
      F.draw(ctx, 'BEST ' + this.hi, LW0, 134, { scale: 2, color: '#ffd9a0' });

      // lives: chunky glowing wedges
      this.hudSectionL(ctx, 'SIGNALS', LW0, 186, LW);
      for (var i = 0; i < Math.min(this.lives, 6); i++) {
        ctx.save();
        ctx.translate(LW0 + 18 + i * 40, 254);
        ctx.fillStyle = C.lime;
        ctx.shadowColor = C.lime; ctx.shadowBlur = 10;
        ctx.beginPath(); ctx.moveTo(6, 0); ctx.arc(0, 0, 13, 0.3, OC.tau - 0.3); ctx.closePath(); ctx.fill();
        ctx.restore();
      }

      // crew board: who is loose and what they are doing — portraits in a
      // column, name + state beside them, all inside the frame
      this.hudSectionL(ctx, 'CREW', LW0, 306, LW);
      for (var k = 0; k < sim.daemons.length; k++) {
        var d = sim.daemons[k];
        var cy = 384 + k * 82;
        var col = d.def.color;
        ctx.save();
        ctx.translate(LW0 + 20, cy);
        ctx.globalAlpha = d.state === 'home' ? 0.35 : d.state === 'eyes' ? 0.5 : 1;
        ctx.fillStyle = OC.rgba(col[0], col[1], col[2], 1);
        ctx.shadowColor = OC.rgba(col[0], col[1], col[2], 0.8); ctx.shadowBlur = 10;
        this.daemonShape(ctx, d, 15, this.time, false);
        ctx.shadowBlur = 0;
        if (d.phase === 'hunt' && d.state === 'out') {
          ctx.strokeStyle = 'rgba(255,150,90,0.95)';
          ctx.lineWidth = 2.4;
          ctx.beginPath(); ctx.arc(0, 0, 22, 0, OC.tau); ctx.stroke();
        } else if (d.state === 'out' || d.state === 'leaving') {
          ctx.strokeStyle = 'rgba(90,180,255,0.6)';
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(0, 0, 22, 0, OC.tau); ctx.stroke();
        }
        ctx.restore();
        var stateTxt = d.state === 'home' ? 'IN CORE' : d.state === 'eyes' ? 'EYES HOME' :
          d.phase === 'hunt' ? 'HUNTING' : 'ROAMING';
        var stateCol = d.state === 'home' ? C.inkDim : d.state === 'eyes' ? '#7fa3c4' :
          d.phase === 'hunt' ? '#ff9a6a' : '#6fc0ff';
        F.draw(ctx, d.def.label, LW0 + 48, cy - 18, { scale: 2, color: '#e8f6ff' });
        F.draw(ctx, stateTxt, LW0 + 48, cy + 8, { scale: 2, color: stateCol });
      }

      // mercy hint: the crew visibly calmer after deaths (quiet, not nagging)
      if (sim.mercy > 0) {
        F.draw(ctx, 'CREW SLOWED ' + (sim.mercy * 3) + '%', LW0, 742,
          { scale: 2, color: '#7fbf8f' });
      }

      /* ================= right panel ================= */
      this.hudSection(ctx, 'MAZE ' + (this.levelIdx + 1) + '/' + OC.LEVELS.length, RX, 36, MW, true);
      // grid name on one line, biggest integer scale that fits the margin
      var ns = F.width(cfg.name, 3) <= MW ? 3 : 2;
      F.draw(ctx, cfg.name, RX, 84, { scale: ns, align: 'right', color: theme.trim, glow: 12 });
      F.draw(ctx, cfg.theme.label, RX, 84 + ns * 7 + 14, { scale: 2, align: 'right', color: '#ffd9a0' });
      F.draw(ctx, cfg.tag.toUpperCase(), RX, 84 + ns * 7 + 38, { scale: 2, align: 'right', color: '#c9b28a' });

      // purge progress — the goal, always visible, filling up
      var left = sim.maze.remaining, total = sim.maze.totalPellets;
      var frac = 1 - left / total;
      var px0 = RX - MW, py0 = 250, ph0 = 24;
      this.hudSection(ctx, 'GRID PURGED', RX, 212, MW, true);
      ctx.save();
      rr(ctx, px0, py0, MW, ph0, 6);
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.15)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.save();
      rr(ctx, px0 + 2, py0 + 2, Math.max(0, (MW - 4) * frac), ph0 - 4, 5);
      ctx.clip();
      var pg = ctx.createLinearGradient(px0, 0, px0 + MW, 0);
      pg.addColorStop(0, theme.trim);
      pg.addColorStop(1, '#ffffff');
      ctx.fillStyle = pg;
      ctx.shadowColor = theme.trim; ctx.shadowBlur = 12;
      ctx.fillRect(px0, py0, MW, ph0);
      ctx.restore();
      // segment ticks
      ctx.strokeStyle = 'rgba(0,0,0,0.4)';
      for (var tI = 1; tI < 10; tI++) {
        ctx.beginPath();
        ctx.moveTo(px0 + MW * tI / 10, py0 + 2);
        ctx.lineTo(px0 + MW * tI / 10, py0 + ph0 - 2);
        ctx.stroke();
      }
      ctx.restore();
      F.draw(ctx, Math.round(frac * 100) + '%', RX, py0 + 40, { scale: 3, align: 'right', color: C.paper, glow: 6 });
      F.draw(ctx, 'BITS: ' + left, RX, py0 + 88, { scale: 2, align: 'right', color: '#bcd8ee' });

      // overclock — the big one now, so it is glanceable while running
      var p = sim.player;
      var by = 470, bh = 26;
      this.hudSection(ctx, 'OVERCLOCK', RX, 432, MW, true);
      ctx.save();
      rr(ctx, px0, by, MW, bh, 7);
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.15)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.save();
      rr(ctx, px0 + 2, by + 2, Math.max(0, (MW - 4) * p.boost), bh - 4, 6);
      ctx.clip();
      var bg2 = ctx.createLinearGradient(px0, 0, px0 + MW, 0);
      bg2.addColorStop(0, '#3df2ff'); bg2.addColorStop(1, '#c9ff4d');
      ctx.fillStyle = p.boosting ? '#ffffff' : bg2;
      ctx.shadowColor = C.cyan; ctx.shadowBlur = p.boosting ? 20 : 8;
      ctx.fillRect(px0, by, MW, bh);
      ctx.restore();
      // charge threshold marker
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.moveTo(px0 + MW * cfg.boostNeed, by + 3);
      ctx.lineTo(px0 + MW * cfg.boostNeed, by + bh - 3);
      ctx.stroke();
      if (p.boostCool > 0) {
        ctx.fillStyle = 'rgba(255,60,90,0.65)';
        ctx.fillRect(px0 + 2, by + 2, (MW - 4) * (p.boostCool / cfg.boostCooldown), bh - 4);
      }
      ctx.restore();
      F.draw(ctx, 'HOLD SHIFT / RT', RX, by + 44, { scale: 2, align: 'right', color: p.boosting ? C.cyan : '#b7d4ea' });

      // fright timer
      if (sim.frightT > 0) {
        var fy = 620;
        this.hudSection(ctx, 'DAEMONS FLEEING', RX, 586, MW, true);
        ctx.save();
        rr(ctx, px0, fy, MW, 16, 5);
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.fill();
        ctx.save();
        rr(ctx, px0 + 2, fy + 2, Math.max(0, (MW - 4) * (sim.frightT / cfg.fright)), 12, 4);
        ctx.clip();
        ctx.fillStyle = sim.frightT < 2 && Math.sin(this.time * 16) > 0 ? '#fff' : '#ff7ad9';
        ctx.shadowColor = '#ff7ad9'; ctx.shadowBlur = 12;
        ctx.fillRect(px0, fy, MW, 16);
        ctx.restore();
        ctx.restore();
      }

      // input status bottom-right
      F.draw(ctx, I.padConnected ? 'PAD LINKED' : 'KEYBOARD', RX, VH - 44,
        { scale: 2, align: 'right', color: I.padConnected ? '#7dff9a' : '#9fc4e0' });
    },

    /* ------------------------------ screens ----------------------------- */
    bigTitle: function (ctx, y) {
      var t = 'OVERCLOCK';
      F.draw(ctx, t, VW / 2 + 5, y + 5, { scale: 13, align: 'center', color: 'rgba(255,40,90,0.55)' });
      F.draw(ctx, t, VW / 2 - 5, y - 2, { scale: 13, align: 'center', color: 'rgba(60,240,255,0.55)' });
      F.draw(ctx, t, VW / 2, y, { scale: 13, align: 'center', color: '#eafcff', glow: 20 });
    },
    screenBackdrop: function (ctx) {
      // the current maze scene, dimmed and blurred by distance: one world
      var layer = this.mazeLayer || (this.demo && this.demo.layer);
      if (layer) {
        ctx.save();
        ctx.globalAlpha = 0.5;
        ctx.drawImage(layer, 0, 0);
        ctx.restore();
        ctx.fillStyle = 'rgba(2,4,12,0.55)';
        ctx.fillRect(0, 0, VW, VH);
      }
    },

    renderBoot: function (ctx) {
      var flick = Math.sin(this.stateT * 40) > -0.6;
      if (flick && this.stateT > 0.3) {
        this.bigTitle(ctx, VH / 2 - 110 + Math.sin(this.stateT * 3) * 3);
        F.draw(ctx, 'BOOTING...', VW / 2, VH / 2 + 60, { scale: 3, align: 'center', color: C.ink });
      }
      var pct = Math.min(1, this.stateT / 1.1);
      ctx.fillStyle = C.cyan;
      ctx.shadowColor = C.cyan; ctx.shadowBlur = 12;
      ctx.fillRect(VW / 2 - 200, VH / 2 + 110, 400 * pct, 8);
      ctx.shadowBlur = 0;
      if (this.stateT > 1.1 && Math.sin(this.time * 4) > -0.3) {
        F.draw(ctx, 'LOADING SIX GRIDS', VW / 2, VH / 2 + 160, { scale: 2, align: 'center', color: C.inkDim });
      }
    },

    renderTitle: function (ctx) {
      var dm = this.demo;
      if (dm) {
        // attract mode: a full-theme live chase behind the title
        ctx.save();
        ctx.globalAlpha = 0.55;
        ctx.drawImage(dm.layer, 0, 0);
        ctx.restore();
        ctx.save();
        ctx.translate(OC.shake.x, OC.shake.y);
        var sim = dm.sim;
        this.drawPellets(ctx, sim.maze, sim.cfg.theme, 0.8);
        this.drawGlows(ctx, sim, 0.7);
        for (var i = 0; i < sim.daemons.length; i++) this.drawDaemon(ctx, sim.daemons[i], 0.75, sim);
        var pl = sim.player;
        ctx.globalAlpha = 0.85;
        this.drawPlayer(ctx, pl, 0.85);
        ctx.restore();
        ctx.shadowBlur = 0;
        ctx.fillStyle = 'rgba(2,4,12,0.42)';
        ctx.fillRect(0, 0, VW, VH);
      }
      var yo = Math.sin(this.time * 1.6) * 4;
      this.bigTitle(ctx, 150 + yo);
      F.draw(ctx, 'A NEON MAZE-CHASE', VW / 2, 300, { scale: 3.4, align: 'center', color: '#ffd9a0', glow: 8 });
      F.draw(ctx, OC.LEVELS.length + ' GENERATED GRIDS  /  NO DEAD ENDS  /  NO TRAPS',
        VW / 2, 352, { scale: 2, align: 'center', color: C.ink });
      if (Math.sin(this.time * 4) > -0.3) {
        F.draw(ctx, 'PRESS ENTER OR A', VW / 2, VH - 230, { scale: 3, align: 'center', color: C.paper, glow: 12 });
      }
      F.draw(ctx, 'ARROWS/WASD/STICK MOVE   SHIFT/RT OVERCLOCK   P START/PAUSE',
        VW / 2, VH - 150, { scale: 2, align: 'center', color: C.ink });
      F.draw(ctx, 'SOUND IS SYNTHESIZED LIVE. NO FILES WERE HARMED.',
        VW / 2, VH - 60, { scale: 2, align: 'center', color: C.ink });
    },

    menuPanel: function (ctx, items, startY) {
      var h = items.length * 66 + 60;
      ctx.save();
      rr(ctx, VW / 2 - 320, startY - 40, 640, h, 16);
      ctx.fillStyle = 'rgba(4,10,22,0.78)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(61,242,255,0.35)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    },
    renderMenu: function (ctx, items) {
      this.screenBackdrop(ctx);
      this.bigTitle(ctx, 90);
      F.draw(ctx, this.state === 'paused' ? 'PAUSED' : 'MAIN MENU', VW / 2, 230,
        { scale: 3, align: 'center', color: C.ink });
      var startY = 330;
      this.menuPanel(ctx, items, startY);
      for (var i = 0; i < items.length; i++) {
        var y = startY + i * 66;
        var sel = i === this.menuIndex;
        if (sel) {
          ctx.save();
          ctx.fillStyle = C.lime; ctx.shadowColor = C.lime; ctx.shadowBlur = 14;
          var tri = VW / 2 - F.width(items[i].label, 2.8) / 2 - 34 + Math.sin(this.time * 8) * 4;
          ctx.beginPath();
          ctx.moveTo(tri, y + 6); ctx.lineTo(tri + 14, y + 12); ctx.lineTo(tri, y + 18);
          ctx.closePath(); ctx.fill();
          ctx.restore();
        }
        F.draw(ctx, items[i].label, VW / 2, y, {
          scale: 2.8, align: 'center', color: sel ? C.paper : '#4d7093', glow: sel ? 10 : 0
        });
      }
      this.renderInputHints(ctx);
    },

    renderSettings: function (ctx) {
      this.screenBackdrop(ctx);
      F.draw(ctx, 'SETTINGS', VW / 2, 150, { scale: 5, align: 'center', color: C.paper, glow: 12 });
      var items = [
        { key: 'music', label: 'MUSIC', val: S.musicVol === undefined ? OC.musicVol() : S.musicVol },
        { key: 'sfx', label: 'EFFECTS', val: S.sfxVol === undefined ? OC.sfxVol() : S.sfxVol },
        { key: 'sound', label: 'SOUND', val: S.enabled ? 1 : 0, bool: true },
        { key: 'back', label: 'BACK', val: null }
      ];
      var startY = 330;
      var py = startY - 44;
      ctx.save();
      rr(ctx, VW / 2 - 320, py, 640, items.length * 84 + 20, 16);
      ctx.fillStyle = 'rgba(4,10,22,0.78)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(61,242,255,0.35)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        var y = startY + i * 84;
        var sel = i === this.settingsIndex;
        F.draw(ctx, it.label, VW / 2 - 290, y + 6, { scale: 2.4, color: sel ? C.paper : '#4d7093', glow: sel ? 8 : 0 });
        if (it.val !== null) {
          var bx = VW / 2 - 40, bw = 330;
          if (it.bool) {
            F.draw(ctx, it.val ? 'ON' : 'OFF', VW / 2 + 125, y, { scale: 2.4, color: it.val ? '#7dff9a' : '#ff7a8a', glow: 8 });
          } else {
            ctx.save();
            rr(ctx, bx, y, bw, 22, 6);
            ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fill();
            ctx.strokeStyle = sel ? C.cyan : 'rgba(255,255,255,0.15)';
            ctx.lineWidth = 1.5; ctx.stroke();
            rr(ctx, bx + 2, y + 2, (bw - 4) * it.val, 18, 5);
            ctx.fillStyle = sel ? '#ffffff' : '#5d9fc0';
            ctx.shadowColor = C.cyan; ctx.shadowBlur = sel ? 10 : 0;
            ctx.fill();
            ctx.restore();
            F.draw(ctx, Math.round(it.val * 100) + '%', bx + bw + 16, y + 2, { scale: 2, color: C.paper });
          }
        } else if (sel) {
          F.draw(ctx, '<', VW / 2 - 24, y, { scale: 2.4, color: C.lime, glow: 8 });
        }
      }
      F.draw(ctx, this.settingsIndex < 2 ? 'LEFT / RIGHT OR STICK ADJUSTS' : 'A / ENTER CONFIRMS',
        VW / 2, 660, { scale: 2, align: 'center', color: C.ink });
      F.draw(ctx, 'ESC OR B BACK', VW / 2, VH - 100, { scale: 2.4, align: 'center', color: C.paper, glow: 6 });
      this.renderInputHints(ctx);
    },
    renderPause: function (ctx) {
      ctx.fillStyle = 'rgba(2,4,12,0.72)';
      ctx.fillRect(0, 0, VW, VH);
      var items = this.menuItems;
      var panelH = 200 + items.length * 66;
      var py = VH / 2 - panelH / 2;
      ctx.save();
      rr(ctx, VW / 2 - 320, py, 640, panelH, 18);
      ctx.fillStyle = 'rgba(4,10,22,0.94)';
      ctx.fill();
      ctx.strokeStyle = C.cyan; ctx.lineWidth = 2;
      ctx.shadowColor = C.cyan; ctx.shadowBlur = 20;
      ctx.stroke();
      ctx.restore();
      F.draw(ctx, 'PAUSED', VW / 2, py + 44, { scale: 4.5, align: 'center', color: C.paper, glow: 12 });
      F.draw(ctx, OC.LEVELS[this.levelIdx].name, VW / 2, py + 118, { scale: 2, align: 'center', color: C.ink });
      for (var i = 0; i < items.length; i++) {
        var y = py + 176 + i * 66;
        var sel = i === this.menuIndex;
        if (sel) {
          ctx.save();
          ctx.fillStyle = C.lime; ctx.shadowColor = C.lime; ctx.shadowBlur = 14;
          var tri = VW / 2 - F.width(items[i].label, 2.8) / 2 - 34 + Math.sin(this.time * 8) * 4;
          ctx.beginPath();
          ctx.moveTo(tri, y + 6); ctx.lineTo(tri + 14, y + 12); ctx.lineTo(tri, y + 18);
          ctx.closePath(); ctx.fill();
          ctx.restore();
        }
        F.draw(ctx, items[i].label, VW / 2, y, {
          scale: 2.8, align: 'center', color: sel ? C.paper : '#4d7093', glow: sel ? 10 : 0
        });
      }
      this.renderInputHints(ctx, VH - 60);
    },
    renderHowto: function (ctx) {
      this.screenBackdrop(ctx);
      var y = 90;
      F.draw(ctx, 'HOW TO PLAY', VW / 2, y, { scale: 4, align: 'center', color: C.paper, glow: 10 }); y += 90;
      var lines = [
        [C.lime, 'EAT EVERY DATA BIT IN THE GRID TO PURGE THE MAZE.'],
        ['#ffd9a0', 'BITS ARE 10. PULSE CELLS ARE 50 AND SCARE THE CREW.'],
        ['#ff7ad9', 'WHILE THEY FLEE THEY ARE SLOW AND EDIBLE - CHAIN THEM'],
        ['#ff7ad9', 'FOR 200, 400, 800... BUT THE FEAR RUNS OUT FAST.'],
        [C.cyan, 'YOU ARE ALWAYS FASTER THAN A DAEMON. OVERCLOCK (SHIFT/RT)'],
        [C.cyan, 'TURNS THAT GAP INTO AN ESCAPE - IT RUNS OUT AND RECHARGES.'],
        [C.amber, 'CHEVRONS ARE WARP TUNNELS. DAEMONS SLOW DOWN IN THEM.'],
        ['#ff5a6e', 'A SOBER DAEMON TAKES A LIFE. THEY HUNT IN TURNS: WATCH'],
        ['#ff5a6e', 'THEIR EYES AND THE RING AROUND THEM - RED RING = HUNTING.'],
        ['#ff5ea8', 'CLEAR A MAZE WITHOUT LOSING A LIFE, GET AN EXTRA ONE.'],
        ['#7dff9a', 'EVERY DEATH ALSO TEACHES THE CREW TO WALK GENTLER.']
      ];
      for (var i = 0; i < lines.length; i++) {
        F.draw(ctx, lines[i][1], VW / 2, y, { scale: 2.1, align: 'center', color: lines[i][0] });
        y += 42;
      }
      y += 16;
      F.draw(ctx, 'CONTROLS', VW / 2, y, { scale: 2.6, align: 'center', color: C.paper }); y += 40;
      F.draw(ctx, 'KEYBOARD   ARROWS OR WASD MOVE - ENTER/SPACE GO - ESC BACK - P PAUSE - SHIFT OVERCLOCK',
        VW / 2, y, { scale: 2, align: 'center', color: '#9fc4e0' }); y += 34;
      F.draw(ctx, '8BITDO (STANDARD MAPPING)   DPAD/STICK MOVE - A GO - B BACK - START PAUSE - RB/RT OVERCLOCK',
        VW / 2, y, { scale: 2, align: 'center', color: '#7dff9a' }); y += 34;
      F.draw(ctx, 'RUMBLE ON BITES AND DEATHS.  M TOGGLES SOUND; VOLUMES LIVE IN SETTINGS.',
        VW / 2, y, { scale: 2, align: 'center', color: '#9fc4e0' });
      F.draw(ctx, 'ESC OR B BACK', VW / 2, VH - 60, { scale: 2.4, align: 'center', color: C.paper, glow: 6 });
    },
    renderScores: function (ctx) {
      this.screenBackdrop(ctx);
      F.draw(ctx, 'HIGH SCORES', VW / 2, 130, { scale: 4.5, align: 'center', color: C.paper, glow: 10 });
      var runs = this.loadRuns();
      if (!runs.length) {
        F.draw(ctx, 'NO RUNS YET. THE GRID WAITS.', VW / 2, 420, { scale: 2.6, align: 'center', color: C.ink });
      }
      for (var i = 0; i < runs.length; i++) {
        var r = runs[i];
        var txt = (i + 1) + '.  ' + ('      ' + r.s).slice(-8) + '   MAZE ' + r.lv +
          (r.w ? '  ALL GRIDS PURGED' : '');
        F.draw(ctx, txt, VW / 2, 260 + i * 62, { scale: 2.6, align: 'center', color: i === 0 ? '#ffd9a0' : '#7fa3c4' });
      }
      F.draw(ctx, 'BEST ' + this.hi, VW / 2, 700, { scale: 2.6, align: 'center', color: C.lime });
      F.draw(ctx, 'ESC OR B BACK', VW / 2, VH - 80, { scale: 2.4, align: 'center', color: C.paper, glow: 6 });
    },
    /* "READY… GO!" — the maze is shown, the crew still, then everyone wakes */
    renderPlayIntro: function (ctx) {
      if (this.playIntro <= 0) return;
      ctx.save();
      if (this.playIntro > 0.55) {
        var k = (1.5 - this.playIntro) / 0.95;           // 0..1 in the READY phase
        var pulse = 1 + 0.06 * Math.sin(this.time * 9);
        ctx.fillStyle = 'rgba(2,4,12,' + (0.28 * OC.clamp(this.playIntro / 0.9, 0, 1)).toFixed(3) + ')';
        ctx.fillRect(0, 0, VW, VH);
        var sc = Math.min(8, 4 + k * 5) * pulse;
        F.draw(ctx, 'READY', VW / 2, VH / 2 - 40, { scale: sc, align: 'center', color: '#eafcff', glow: 18 });
        if (k > 0.35) {
          F.draw(ctx, 'CREW WAKING', VW / 2, VH / 2 + 30,
            { scale: 2, align: 'center', color: '#9fc4e0' });
        }
      } else {
        var g = this.playIntro / 0.55;                    // 1..0 in the GO phase
        var gsc = 9 + (1 - g) * 5;
        ctx.globalAlpha = Math.min(1, g * 1.6);
        F.draw(ctx, 'GO!', VW / 2, VH / 2 - 30, { scale: gsc, align: 'center', color: C.lime, glow: 26 });
      }
      ctx.restore();
    },

    renderReady: function (ctx) {
      this.renderWorld(ctx, this.sim, this.mazeLayer, 0.55, true);
      this.renderHUD(ctx);
      var cfg = this.sim.cfg, theme = cfg.theme;
      ctx.fillStyle = 'rgba(2,4,12,0.35)';
      ctx.fillRect(0, 0, VW, VH);
      var crew = [];
      for (var i = 0; i < this.sim.daemons.length; i++) {
        crew.push(OC.DAEMONS[this.sim.daemons[i].type].label.slice(0, 4));
      }
      F.draw(ctx, 'MAZE ' + (this.levelIdx + 1) + ' OF ' + OC.LEVELS.length, VW / 2, 300,
        { scale: 2.4, align: 'center', color: C.ink });
      F.draw(ctx, cfg.name, VW / 2, 350, { scale: 6, align: 'center', color: theme.trim, glow: 18 });
      F.draw(ctx, cfg.tag.toUpperCase(), VW / 2, 445, { scale: 2.4, align: 'center', color: '#ffd9a0' });
      F.draw(ctx, this.sim.daemons.length + ' DAEMONS   PULSE CELLS ' + cfg.fright + 'S   TUNNELS ' +
        this.sim.maze.tunnels.length, VW / 2, 510, { scale: 2, align: 'center', color: C.cyan });
      F.draw(ctx, 'CREW: ' + crew.join('   '), VW / 2, 556, { scale: 2, align: 'center', color: '#7fa3c4' });
      if (this.diedThisLevel) {
        F.draw(ctx, 'LIVES LEFT ' + this.lives, VW / 2, 610, { scale: 2, align: 'center', color: '#ff5a6e' });
      }
      if (this.stateT < 0.6) {
        ctx.save();
        ctx.globalAlpha = 1 - this.stateT / 0.6;
        F.draw(ctx, cfg.name, VW / 2, 350, { scale: 6 + this.stateT * 10, align: 'center', color: '#fff' });
        ctx.restore();
      }
      if (Math.sin(this.time * 5) > -0.2) {
        F.draw(ctx, 'ENTER / A TO GO', VW / 2, 700, { scale: 2.6, align: 'center', color: C.paper, glow: 8 });
      }
    },
    renderClear: function (ctx) {
      this.renderWorld(ctx, this.sim, this.mazeLayer, 1, false);
      this.renderHUD(ctx);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.sin(this.stateT * 12) > 0 ? 0.16 : 0.05;
      ctx.drawImage(this.mazeLayer, 0, 0);
      ctx.restore();
      // staged fanfare: the title slams in, then the bonus counts up
      var inT = OC.clamp(this.stateT / 0.4, 0, 1);
      var sc = 6 * (0.4 + 0.6 * OC.easeOutBack(inT));
      F.draw(ctx, 'GRID PURGED', VW / 2, 330, { scale: inT >= 1 ? 6 : sc, align: 'center', color: C.lime, glow: 22 });
      if (this.stateT > 0.35) {
        F.draw(ctx, this.sim.maze.name + ' OFFLINE', VW / 2, 420, { scale: 3, align: 'center', color: C.paper });
      }
      if (this.stateT > 0.7) {
        var shown = Math.round(this.clearBonus * OC.clamp((this.stateT - 0.7) / 0.9, 0, 1));
        F.draw(ctx, 'MAZE BONUS ' + shown, VW / 2, 478, { scale: 2.5, align: 'center', color: '#ffd9a0', glow: 8 });
      }
      if (this.stateT > 1.7) {
        F.draw(ctx, (this.levelIdx + 1 < OC.LEVELS.length ? 'NEXT: ' + OC.LEVELS[this.levelIdx + 1].name
          : 'THE CORE IS NEXT'), VW / 2, 528, { scale: 2.5, align: 'center', color: '#9fc4e0' });
      }
    },
    renderGameOver: function (ctx) {
      ctx.fillStyle = '#02030a';
      ctx.fillRect(0, 0, VW, VH);
      PT.draw(ctx);
      var gl = Math.sin(this.time * 20) > -0.8;
      F.draw(ctx, 'SYSTEM HALT', VW / 2, 260, { scale: 8, align: 'center', color: gl ? '#ff3b4e' : '#801020', glow: 24 });
      F.draw(ctx, 'FINAL SCORE  ' + this.score, VW / 2, 420, { scale: 3, align: 'center', color: C.paper });
      if (this.newBest) F.draw(ctx, 'NEW PERSONAL BEST', VW / 2, 486, { scale: 2.6, align: 'center', color: '#ffd9a0', glow: 10 });
      F.draw(ctx, 'FELL ON MAZE ' + (this.levelIdx + 1) + ' OF ' + OC.LEVELS.length +
        '  /  ' + OC.LEVELS[this.levelIdx].name,
        VW / 2, 546, { scale: 2, align: 'center', color: C.ink });
      F.draw(ctx, 'THE CREW KEEPS THE GRID. FOR NOW.', VW / 2, 600, { scale: 2, align: 'center', color: C.inkDim });
      if (this.stateT > 2.0 && Math.sin(this.time * 4) > -0.3) {
        F.draw(ctx, 'PRESS ENTER / A', VW / 2, 720, { scale: 2.6, align: 'center', color: C.paper });
      }
    },
    renderVictory: function (ctx) {
      ctx.fillStyle = '#02030a';
      ctx.fillRect(0, 0, VW, VH);
      if (OC.random() < 0.3) {
        PT.burst(OC.rand(160, VW - 160), OC.rand(100, 320),
          [C.lime, C.cyan, '#ff7ad9', C.dot], 8, { speed: 160, life: 1, grav: 120, square: true });
      }
      PT.draw(ctx);
      this.bigTitle(ctx, 180);
      F.draw(ctx, 'ROOT ACCESS GRANTED', VW / 2, 340, { scale: 4.5, align: 'center', color: C.lime, glow: 20 });
      F.draw(ctx, 'SIX GRIDS PURGED. THE MACHINE RUNS COOL AND YOU OWN IT.',
        VW / 2, 430, { scale: 2.2, align: 'center', color: '#ffd9a0' });
      F.draw(ctx, 'FINAL SCORE  ' + this.score, VW / 2, 510, { scale: 3, align: 'center', color: C.paper });
      F.draw(ctx, this.newBest ? 'NEW PERSONAL BEST' : 'BEST ' + this.hi, VW / 2, 578,
        { scale: 2.2, align: 'center', color: C.cyan });
      F.draw(ctx, 'THANK YOU FOR PLAYING OVERCLOCK', VW / 2, 640, { scale: 2, align: 'center', color: C.ink });
      if (this.stateT > 2.2 && Math.sin(this.time * 4) > -0.3) {
        F.draw(ctx, 'PRESS ENTER / A', VW / 2, 760, { scale: 2.6, align: 'center', color: C.paper });
      }
    },
    renderInputHints: function (ctx, y) {
      y = y === undefined ? VH - 60 : y;
      var msg = I.padConnected
        ? 'DPAD/STICK SELECT   A CONFIRM   B BACK   START PAUSE'
        : 'ARROWS/WASD SELECT   ENTER CONFIRM   ESC BACK   P PAUSE';
      F.draw(ctx, msg, VW / 2, y, { scale: 2, align: 'center', color: C.inkDim });
    },
    /* Browsers only let audio start after a key/click/touch; a gamepad button
       is not user activation, so say so instead of failing silently. */
    renderAudioHint: function (ctx) {
      if (this.audioReady || this.state === 'boot') return;
      var y = 40;
      ctx.save();
      ctx.globalAlpha = 0.85 + 0.15 * Math.sin(this.time * 5);
      F.draw(ctx, 'SOUND NEEDS ONE KEY PRESS OR CLICK FIRST', VW / 2, y,
        { scale: 2.2, align: 'center', color: '#ffd9a0', glow: 8 });
      F.draw(ctx, '(A GAMEPAD BUTTON CANNOT WAKE THE AUDIO DRIVER)', VW / 2, y + 40,
        { scale: 2, align: 'center', color: '#9fc4e0' });
      ctx.restore();
    }
  };

  OC.Game = G;
})(typeof window !== 'undefined' ? window : globalThis);
