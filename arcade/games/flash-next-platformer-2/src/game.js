/* EMBERLING — src/game.js
   The engine: fixed 60 Hz step, state machine (title / intro / play / pause /
   clear / ember / gameover / ending / credits), camera, all rendering, the HUD
   and the screens. Every screen is driven by the same input action names, so
   keyboard and gamepad both work everywhere.

   STORY IN ONE LINE: the Sunforge went dark and broke into four embers. You
   are Pip, an ember-fox whose tail is the last spark, and you are walking the
   four places the embers landed to bring the light back to the burrow.
*/
(function (PL) {
  'use strict';

  var V = PL.util, F = PL.font, A = PL.art;
  var VW = PL.VW, VH = PL.VH, TAU = V.TAU, T = 16;
  var clamp = V.clamp, lerp = V.lerp, rand = V.rand, randi = V.randi, pick = V.pick;

  var PAL = {
    ink: '#12101a', paper: '#ffe9a0', warm: '#ffd257', amber: '#ffb14a',
    ember: '#ff8a2a', red: '#ff5b3a', rose: '#ff5d7a', cool: '#8ef0ff',
    sea: '#3ba9c8', lilac: '#c9a8ff', moss: '#8cc873', dim: '#9a86a8',
    slate: '#5a4a62', night: '#1b1430', void: '#0b0812'
  };

  var EMBERS = [
    { col: '#8cc873', name: 'VERDANT EMBER', ability: 'DOUBLE JUMP', key: 'JUMP TWICE', line: 'PIP SPLIT THE AIR IN TWO.' },
    { col: '#ffb14a', name: 'CINDER EMBER', ability: 'DASH', key: 'DASH (X / RB)', line: 'PIP LEARNED TO FALL SIDEWAYS.' },
    { col: '#8ef0ff', name: 'TIDE EMBER', ability: 'WIND STEP', key: 'GLIDE + DASH REFRESH', line: 'PIP STAYED A LITTLE LONGER IN THE AIR.' },
    { col: '#c9a8ff', name: 'STORM EMBER', ability: 'THE SUNFORGE', key: 'EVERYTHING YOU HAVE', line: 'THE LAST EMBER WAS NEVER THE MOTH\u2019S.' }
  ];

  var ENDING = [
    'FOUR EMBERS. ONE SPARK CARRYING THEM HOME.',
    '',
    'THE FORGE DID NOT ROAR. IT ONLY STOOD UP,',
    'AND EVERY LANTERN IN THE BURROW TURNED AROUND TO LOOK.',
    '',
    'THE RINDBACKS CAME OUT OF THE MOSS TO SEE.',
    'THE FOUNDRY COUNTED ITS LAST BEAT AND RESTED.',
    'THE SEA WENT BACK TO BEING ONLY A SEA.',
    'THE MOTH SAT DOWN BESIDE THE FIRE AND STOPPED BEING A STORM.',
    '',
    'PIP SLEPT WITH A TAIL FULL OF LIGHT,',
    'AND NOTHING IN THE DARK HAD A NAME FOR COLD ANY MORE.'
  ];

  /* ==================================================================== */
  function Game(canvas) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.ctx.imageSmoothingEnabled = false;
    this.buf = A.mk(VW, VH);           // scene buffer, composited with effects
    this.bctx = this.buf.x;

    this.state = 'title'; this.stateT = 0; this.t = 0;
    this.levelIndex = 0;
    this.W = null; this.player = null;
    this.parts = null;
    this.cam = new V.Camera();
    this.lives = 5; this.score = 0; this.best = V.save.best || 0;
    this.levelTime = 0; this.levelDeaths = 0; this.runDeaths = 0;
    this.totalMotes = 0;
    this.abi = 0;                      // abilities owned (1..4)
    this.got = [false, false, false, false];
    this.hitStop = 0; this.flash = 0; this.flashCol = '#fff'; this.fade = 0; this.fadeDir = 0;
    this.respawnT = 0;
    this.bossActive = false; this.bossDown = false; this.bossDownT = 0;
    this.cut = null;
    this.menu = null;
    this.bannerMsg = null;
    this.weather = [];
    this.padSeen = false;
    this.padNote = 0;
    this.stats = null;
    this.helpPage = 0;
    this.newBest = false;
    this.clickPulse = 0;
    this.titlePip = 0;
    this.endingT = 0;
    this.transition = null;            // {t, dur, fn}
    this.shakeFrames = 0;
    this.moteMsg = 0;
    this.lastSong = '';
    this.timeScale = 1;              // assist slow motion
    this.assist = { god: false, hearts: false, slow: false, climb: false };
    if (V.save.assist) for (var ak in this.assist) if (V.save.assist[ak]) this.assist[ak] = true;
    this.assistGod = this.assist.god;
    this.timeScale = this.assist.slow ? 0.6 : 1;
    this.camAnchorY = null;          // camera: the height of the last platform
    this.camLook = 0;                // camera: smoothed look-ahead offset
    this.hurtPulse = 0;              // red edge pulse after taking a hit
  }

  /* ---------------- assist options ----------------
     A platformer should not dare you to quit. Everything here is off by
     default, lives in the pause menu, is saved with the record, and does not
     change what the level asks of you - only how much it is allowed to take. */
  Game.prototype.maxHearts = function () { return this.assist.hearts ? 8 : PL.PHYS.HEARTS; };
  Game.prototype.assistOn = function () {
    return !!(this.assist.god || this.assist.hearts || this.assist.slow || this.assist.climb);
  };
  Game.prototype.setAssist = function (k, on) {
    this.assist[k] = !!on;
    this.assistGod = !!this.assist.god;
    V.save.assist = { god: this.assist.god, hearts: this.assist.hearts, slow: this.assist.slow, climb: this.assist.climb };
    V.flush();
    if (k === 'hearts' && on) this.lives = Math.max(this.lives, this.maxHearts());
    this.timeScale = this.assist.slow ? 0.6 : 1;
    if (this.player) this.player.jumps = 0;      // never strand a mid-air jump on a toggle
    PL.audio.sfx('uiSel');
  };

  /* ---------------- state machine ---------------- */
  Game.prototype.setState = function (s) {
    if (this.state === s) return;
    this.state = s; this.stateT = 0;
    this.menu = null;
    var song = { title: 'title', help: 'title', intro: '', play: '', pause: '', clear: '', bossdown: '', ember: 'win', gameover: '', ending: 'win', credits: 'win' }[s];
    if (s !== 'play') PL.audio.setTension(0);
    if (s === 'intro' && this.W) song = this.W.L.meta.song;
    if (s === 'play' && this.W) song = this.bossActive ? 'boss' : this.W.L.meta.song;
    if (song) PL.audio.playSong(song);
    else PL.audio.stopSong();
  };
  Game.prototype.banner = function (msg, col) {
    this.bannerMsg = { text: msg, col: col || PAL.paper, t: 0, life: 150 };
  };
  Game.prototype.shakeQ = function (a, f) { this.cam.quake(a, f); };
  Game.prototype.comboBreak = function () { if (this.player) { this.player.combo = 0; this.player.comboT = 0; } };

  /* ---------------- level lifecycle ---------------- */
  Game.prototype.loadLevel = function (i, fresh) {
    this.levelIndex = clamp(i, 0, PL.levels.count - 1);
    var lvl = PL.levels.build[this.levelIndex]();
    this.W = new PL.World(lvl).build();
    this.parts = this.W.parts;
    this.player = new PL.Player(this.W, this);
    this.player.ability = 1 + this.abi;          // abi = extra abilities earned
    this.W.frame = 0;
    this.levelTime = 0; this.levelDeaths = 0;
    this.bossActive = false; this.bossDown = false; this.bossDownT = 0;
    this.checkpoint = null;
    this.cut = null; this.bannerMsg = null;
    this.weather.length = 0;
    this.cam.bounds(this.W.pxW, this.W.pxH);
    this.cam.follow(this.player.centerX(), this.player.centerY(), this.player.w, this.player.h, true);
    this.camAnchorY = this.player.centerY();
    this.camLook = 0;
    this.hurtPulse = 0;
    this.lastSong = '';
  };
  Game.prototype.beginLevel = function (i) {
    this.loadLevel(i);
    this.setState('intro');
  };
  Game.prototype.startRun = function () {
    this.lives = this.maxHearts(); this.score = 0; this.abi = 0; this.runDeaths = 0; this.runTime = 0;
    this.got = [false, false, false, false];
    this.newBest = false;
    this.beginLevel(0);
  };
  Game.prototype.restartLevel = function () {
    var keep = this.abi;
    this.loadLevel(this.levelIndex);
    this.abi = keep;
    this.player.ability = 1 + this.abi;
    this.setState('play');
    PL.audio.playSong(this.bossActive ? 'boss' : this.W.L.meta.song);
    PL.audio.sfx('pauseOut');
  };
  Game.prototype.respawnPlayer = function () {
    var p = this.player, s = p.spawn;
    // dying to Voltrax sends you back to the arena door, not all the way down the spire
    if (this.bossActive && this.W.boss && !this.W.boss.dead) {
      var ar = this.W.boss.arena;
      s = { x: (ar.x + 3) * T, y: (ar.y + ar.h) * T - p.h - 1 };
    }
    p.reset(s.x, s.y, 84);          // grace frames so a respawn can never be an instant kill
    // give crumbling stone a second chance
    for (var k in this.W.crumble) { this.W.crumble[k].gone = false; this.W.crumble[k].t = 0; }
    this.parts.clear();
    this.cam.follow(p.centerX(), p.centerY(), p.w, p.h, true);
    this.camAnchorY = p.centerY();
    this.camLook = 0;
  };
  Game.prototype.winLevel = function () {
    if (this.state !== 'play') return;
    var m = this.W.L.meta;
    this.stats = {
      name: m.name, id: m.id, motes: this.W.motes, total: this.W.motesTotal,
      time: this.levelTime, deaths: this.levelDeaths, score: this.score
    };
    this.score += 1000 + Math.max(0, 2400 - Math.floor(this.levelTime / 60) * 20) + this.lives * 150;
    if (this.score > this.best) { this.best = this.score; this.newBest = true; V.save.best = this.best; V.flush(); }
    PL.audio.stopSong();
    PL.audio.sfx('fanfare');
    this.player.frameName = 'celebrate';
    this.bossActive = false;
    if (this.levelIndex >= 3) this.setState('bossdown');
    else this.setState('clear');
  };

  /* ---------------- input helpers per screen ---------------- */
  Game.prototype.confirm = function () { return PL.input.hit('confirm') || PL.input.hit('jump'); };
  Game.prototype.back = function () { return PL.input.hit('back'); };

  Game.prototype.pollGlobal = function () {
    var inp = PL.input;
    if (inp.hit('mute')) {
      var on = !PL.audio.musicOn();
      PL.audio.setMusic(on); PL.audio.setSfx(on);
      V.save.music = on; V.save.sfx = on; V.flush();
      PL.audio.sfx('mute');
      this.banner(on ? 'SOUND ON' : 'SOUND OFF', PAL.dim);
    }
    if (inp.hit('fullscreen')) this.fullscreen();
    var pc = inp.padCount();
    if (pc && !this.padSeen) { this.padSeen = true; this.padNote = 200; this.padName = inp.padName(); }
    if (this.padNote > 0) this.padNote--;
  };
  Game.prototype.fullscreen = function () {
    var d = document.documentElement;
    try {
      if (!document.fullscreenElement) (d.requestFullscreen || d.webkitRequestFullscreen || function () { }).call(d);
      else (document.exitFullscreen || document.webkitExitFullscreen || function () { }).call(document);
    } catch (e) { }
  };

  /* ==================================================================== */
  /*                              UPDATE                                   */
  /* ==================================================================== */
  Game.prototype.update = function () {
    var inp = PL.input;
    this.t++; this.stateT++;
    this.pollGlobal();
    if (this.hitStop > 0) { this.hitStop--; return; }
    if (this.flash > 0) this.flash--;
    if (this.bannerMsg) { this.bannerMsg.t++; if (this.bannerMsg.t > this.bannerMsg.life) this.bannerMsg = null; }
    if (this.transition) {
      this.transition.t++;
      if (this.transition.t >= this.transition.dur) { var f = this.transition.fn; this.transition = null; if (f) f(); }
      return;
    }

    switch (this.state) {
      case 'title': this.upTitle(); break;
      case 'help': this.upHelp(); break;
      case 'intro': this.upIntro(); break;
      case 'play': this.upPlay(); break;
      case 'pause': this.upPause(); break;
      case 'clear': this.upClear(); break;
      case 'ember': this.upEmber(); break;
      case 'gameover': this.upOver(); break;
      case 'bossdown': this.upBossDown(); break;
      case 'ending': this.upEnding(); break;
      case 'credits': this.upCredits(); break;
    }
    this.updateWeather();
  };

  /* ---------------- title ---------------- */
  Game.prototype.upTitle = function () {
    var inp = PL.input;
    this.titlePip += 0.05;
    if (!this.menu) {
      this.menu = { i: 0, items: ['START', 'HOW TO PLAY', 'ERASE RECORD'] };
    }
    var m = this.menu, n = m.items.length;
    var d = inp.stepY();
    if (!d) d = inp.axisY() > 0.6 ? 1 : inp.axisY() < -0.6 ? -1 : 0;
    if (inp.stepX()) { m.i = (m.i + inp.stepX() + n) % n; PL.audio.sfx('uiMove'); }
    else if (Math.abs(d) > 0.5 && !this._tLock) { m.i = (m.i + d + n) % n; PL.audio.sfx('uiMove'); this._tLock = 14; }
    if (this._tLock > 0) this._tLock--;
    if (this.confirm()) {
      PL.audio.sfx('uiSel');
      if (m.i === 0) { this.startRun(); this.transition = { t: 0, dur: 22, fn: null }; }
      else if (m.i === 1) this.setState('help');
      else { V.save.best = 0; V.flush(); this.best = 0; PL.audio.sfx('uiBack'); this.banner('RECORD ERASED', PAL.dim); }
    }
  };

  Game.prototype.upHelp = function () {
    var inp = PL.input;
    if (inp.hit('right') || inp.hit('down') || inp.stepX() > 0) { this.helpPage = (this.helpPage + 1) % 3; PL.audio.sfx('uiMove'); }
    else if (inp.hit('left') || inp.hit('up')) { this.helpPage = (this.helpPage + 2) % 3; PL.audio.sfx('uiMove'); }
    if (this.back() || (this.confirm() && this.stateT > 20)) { this.setState('title'); PL.audio.sfx('uiBack'); }
  };

  /* ---------------- intro card ---------------- */
  Game.prototype.upIntro = function () {
    var inp = PL.input;
    if ((this.confirm() && this.stateT > 24) || this.stateT > 420) {
      this.setState('play');
      this.levelStart = this.t;
    }
    if (this.back() && this.stateT > 30) { this.setState('title'); PL.audio.sfx('uiBack'); }
  };

  /* ---------------- play ---------------- */
  Game.prototype.upPlay = function () {
    var inp = PL.input, W = this.W, p = this.player;

    if (this.cut) { this.updateCut(); return; }

    if (inp.hit('pause')) { this.setState('pause'); PL.audio.sfx('pauseIn'); return; }
    if (inp.hit('restart')) { PL.audio.sfx('uiSel'); this.restartLevel(); return; }

    this.levelTime++; this.runTime = (this.runTime || 0) + 1;
    W.frame++;
    W.tideUpdate();

    // adaptive sound: the low layer only arrives when the run gets sharp - the
    // moth, one heart left, or a lung running out
    var tens = 0;
    if (this.bossActive && W.boss && !W.boss.dead) tens = 0.5 + (1 - W.boss.hp / W.boss.maxhp) * 0.5;
    else if (this.lives === 1 && !p.dead) tens = 0.62;
    else if (p.breath < 90 && !p.dead) tens = 0.45;
    PL.audio.setTension(tens);
    if (this.lives === 1 && !p.dead && this.levelTime % 68 === 0) PL.audio.sfx('pulse');

    // boss down -> the settle in upBossDown()

    if (this.respawnT > 0) {
      this.respawnT--;
      if (!this.respawnT) { this.respawnPlayer(); }
    } else {
      p.update(this);
    }

    // moving solids first so riders get carried
    for (var i = 0; i < W.solids.length; i++) W.solids[i].update(this);

    // entities
    for (i = 0; i < W.ents.length; i++) {
      var e = W.ents[i];
      if (e.dead || e.got) continue;
      if (!this.near(e, 620)) continue;
      e.update(this);
      if (e instanceof PL.entities.Mob && !e.dead) e.touch(p, this);
    }
    W.ents = W.ents.filter(function (e) { return !e.dead && !e.got; });
    for (i = 0; i < W.checkpoints.length; i++) W.checkpoints[i].update(this);
    if (W.exit) W.exit.update(this);            // the sun shard: touch it and the level is won

    // stepping into the arena seals the gate and wakes Voltrax
    if (W.boss && !this.bossActive && !this.bossDown && !W.boss.dead && !this.cut && !p.dead &&
      p.centerX() > (W.boss.arena.x + 2.5) * T) {
      this.startBoss();
    }

    // projectiles
    for (i = 0; i < W.shots.length; i++) W.shots[i].update(this);
    W.shots = W.shots.filter(function (s) { return !s.dead; });

    // boss
    if (W.boss) {
      W.boss.update(this);
      if (this.bossActive && W.boss.dead) this.bossActive = false;
    }
    // boss lightning columns
    for (i = 0; i < W.bolts2.length; i++) {
      var b2 = W.bolts2[i]; b2.t++;
      if (b2.t === b2.warn) PL.audio.sfx('bolt');
      if (b2.t > b2.warn && b2.t < b2.warn + 16 && p.inv <= 0 && !p.dead) {
        var br = p.hurtRect();
        if (br.x < b2.tx * T + 13 && br.x + br.w > b2.tx * T + 3) p.hurt(b2.tx * T, 'bolt');
      }
    }
    W.bolts2 = W.bolts2.filter(function (b) { return b.t < b.warn + 18; });

    W.stepCrumble();
    this.parts.update();
    if (this.W.doubleJumpFx) this.W.doubleJumpFx--;

    // camera. Look where Pip is going, hold still while he walks a ledge, and
    // lead the view down a fall so the landing surface is always on screen.
    if (this.bossActive && W.boss && !W.boss.dead) {
      // keep both Pip and the moth on screen: bias the camera toward Voltrax
      var by = lerp(p.centerY(), W.boss.y + W.boss.h / 2 + 26, 0.34);
      this.cam.follow(lerp(p.centerX(), W.boss.x + W.boss.w / 2, 0.28), by, p.w, p.h);
    } else {
      var look = clamp(p.vx * 15, -48, 48);
      if (Math.abs(p.vx) > 0.5) this.camLook = look;   // hold the offset while standing
      var cx = p.centerX() + (this.camLook || 0);
      var ay = this.camAnchorY == null ? p.centerY() : this.camAnchorY;
      if (p.onGround || p.coyote > 0) {
        this.camAnchorY = p.centerY();
      } else {
        var dy = p.centerY() - ay;
        if (dy > 22) ay = p.centerY() - 22;            // falling: follow, but softly
        else if (dy < -70) ay = p.centerY() + 70;      // jumping: no yank until he is really gone
      }
      var fall = p.vy > 2.5;
      this.cam.follow(cx, ay, p.w, p.h, false, fall ? 0.60 : 0.54, fall ? 13 : 8.5);
    }
    this.cam.update();
    if (this.hurtPulse > 0) this.hurtPulse--;
  };
  Game.prototype.near = function (e, d) {
    var cx = this.cam.x + VW / 2, cy = this.cam.y + VH / 2;
    var x = e.x != null ? e.x : this.player.x, y = e.y != null ? e.y : this.player.y;
    return Math.abs(x - cx) < d && Math.abs(y - cy) < d;
  };

  Game.prototype.startBoss = function () {
    var W = this.W, ar = W.boss.arena;
    this.bossActive = true;
    PL.audio.playSong('boss');
    this.cut = { kind: 'bossintro', t: 0, dur: 190 };
    // seal the arena on the left
    W.walls.push({ x: ar.x * T - 8, y: ar.y * T, w: 8, h: ar.h * T, dx: 0, dy: 0, gate: true });
    PL.audio.sfx('gate');
  };
  Game.prototype.updateCut = function () {
    var c = this.cut; c.t++;
    if (c.kind === 'bossintro' && this.W.boss) {
      this.W.boss.t++; this.W.boss.st++;
      this.W.boss.y = lerp(this.W.boss.y, this.W.boss.y0, 0.04);
    }
    if ((c.t > 60 && this.confirm()) || c.t >= c.dur) {
      if (c.kind === 'bossintro') { PL.audio.sfx('uiSel'); }
      this.cut = null;
    }
  };

  /* ---------------- pause ---------------- */
  /* The pause menu is also where the assist options live, so that a stuck
     player finds them without leaving the game or looking at a manual. */
  Game.prototype.pauseItems = function () {
    var a = this.assist, sw = function (v) { return v ? '[ON ]' : '[OFF]'; };
    return [
      { t: 'RESUME', k: 'resume' },
      { t: 'HOW TO PLAY', k: 'help' },
      { t: 'RESTART LEVEL', k: 'restart' },
      { t: 'ASSIST  NEVER LOSE A HEART ' + sw(a.god), k: 'god' },
      { t: 'ASSIST  EIGHT HEARTS      ' + sw(a.hearts), k: 'hearts' },
      { t: 'ASSIST  SLOW MOTION       ' + sw(a.slow), k: 'slow' },
      { t: 'ASSIST  CLIMB ANY WALL    ' + sw(a.climb), k: 'climb' },
      { t: 'QUIT TO TITLE', k: 'quit' }
    ];
  };
  Game.prototype.upPause = function () {
    var inp = PL.input;
    if (!this.menu) this.menu = { i: 0, items: this.pauseItems() };
    var m = this.menu, n = m.items.length;
    var d = inp.stepY() || inp.stepX();
    if (d && !this._pLock) { m.i = (m.i + (d > 0 ? 1 : -1) + n) % n; PL.audio.sfx('uiMove'); this._pLock = 12; }
    if (this._pLock > 0) this._pLock--;

    var act = function (k) {
      if (k === 'resume') { this.setState('play'); PL.audio.sfx('pauseOut'); this.menu = null; }
      else if (k === 'help') { this.helpPage = 0; this.setState('help'); }
      else if (k === 'restart') this.restartLevel();
      else if (k === 'quit') { this.menu = null; this.setState('title'); PL.audio.sfx('uiBack'); }
      else this.setAssist(k, !this.assist[k]);        // toggling keeps the menu open
    }.bind(this);

    if (inp.hit('pause') || this.back()) { act('resume'); return; }
    if (inp.hit('dash')) { act(m.items[m.i].k); return; }   // A/dash also toggles: one button is enough
    if (this.confirm()) act(m.items[m.i].k);
  };

  /* ---------------- clear / ember ---------------- */
  Game.prototype.upClear = function () {
    if ((this.confirm() && this.stateT > 40) || this.stateT > 540) {
      PL.audio.sfx('uiSel');
      this.got[this.levelIndex] = true;
      this.abi = Math.max(this.abi, this.levelIndex + 1);
      this.setState('ember');
    }
  };
  Game.prototype.upEmber = function () {
    this.parts.update();
    if ((this.confirm() && this.stateT > 40) || this.stateT > 560) {
      PL.audio.sfx('uiSel');
      this.beginLevel(this.levelIndex + 1);
    }
  };

  /* ---------------- gameover ----------------
     Running the whole level again after a game over is how people close the
     tab. The lit lantern is still lit, so the first option puts you back there
     with full hearts and a quarter of the score; restarting the level is still
     there underneath for anyone who wants the run clean. */
  Game.prototype.overItems = function () {
    return this.checkpoint
      ? ['CONTINUE AT THE LANTERN', 'RESTART THE LEVEL', 'QUIT TO TITLE']
      : ['RESTART THE LEVEL', 'QUIT TO TITLE'];
  };
  Game.prototype.upOver = function () {
    var items = this.overItems();
    if (!this.menu || this.menu.items.length !== items.length || this.menu.items[0] !== items[0]) {
      this.menu = { i: 0, items: items };
    }
    var inp = PL.input, m = this.menu, n = m.items.length;
    var d = inp.stepY() || inp.stepX();
    if (d && !this._oLock) { m.i = (m.i + (d > 0 ? 1 : -1) + n) % n; PL.audio.sfx('uiMove'); this._oLock = 12; }
    if (this._oLock > 0) this._oLock--;
    if (this.confirm() && this.stateT > 20) {
      PL.audio.sfx('uiSel');
      var it = m.items[m.i];
      if (it === 'CONTINUE AT THE LANTERN') {
        this.score = Math.floor(this.score * 0.75);
        this.lives = this.maxHearts();
        this.levelDeaths = 0;
        this.respawnPlayer();
        this.setState('play');
      } else if (it === 'RESTART THE LEVEL') {
        this.lives = this.maxHearts();
        this.loadLevel(this.levelIndex);
        this.player.ability = 1 + this.abi;
        this.setState('play');
      } else { this.setState('title'); }
    }
  };

  /* ---------------- after the moth ---------------- */
  Game.prototype.upBossDown = function () {
    var W = this.W, p = this.player;
    this.stateT++;
    W.frame++;
    W.tideUpdate();
    p.update(this);
    for (var i = 0; i < W.solids.length; i++) W.solids[i].update(this);
    if (W.boss) W.boss.update(this);
    W.stepCrumble();
    this.parts.update();
    this.cam.follow(p.centerX(), p.centerY(), p.w, p.h);
    this.cam.update();
    if (this.stateT === 40) {
      this.score += 5000;
      if (this.score > this.best) { this.best = this.score; V.save.best = this.best; V.flush(); }
    }
    if (this.stateT > 260 || (this.stateT > 120 && this.confirm())) {
      this.endingT = 0;
      this.setState('ending');
    }
  };

  /* ---------------- ending ---------------- */
  Game.prototype.upEnding = function () {
    this.endingT++;
    this.parts.update();
    if (this.endingT % 26 === 0) {
      this.parts.spawn({
        x: rand(0, VW), y: VH + 6, vx: rand(-0.2, 0.2), vy: rand(-0.9, -0.35),
        life: randi(150, 260), col: pick(['#ffd257', '#ffb14a', '#8ef0ff', '#c9a8ff', '#8cc873']),
        size: randi(1, 2), g: -0.004, drag: 0.999, shape: 'rect'
      });
    }
    if ((this.confirm() && this.endingT > 100) || this.endingT > 2100) {
      PL.audio.sfx('uiSel');
      this.setState('credits');
    }
  };
  Game.prototype.upCredits = function () {
    var inp = PL.input;
    this.parts.update();
    if ((this.confirm() && this.stateT > 50) || this.back()) {
      PL.audio.sfx('uiBack');
      this.endingT = 0;
      this.setState('title');
    }
  };

  /* ==================================================================== */
  /*                              DRAW                                     */
  /* ==================================================================== */
  Game.prototype.draw = function () {
    var ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;
    switch (this.state) {
      case 'title': this.drawTitle(); break;
      case 'help': this.drawHelp(); break;
      case 'intro': this.drawWorldScene(); this.drawIntro(); break;
      case 'play': this.drawWorldScene(); this.drawHud(); if (this.cut) this.drawCut(); break;
      case 'pause': this.drawWorldScene(); this.drawHud(); this.drawPause(); break;
      case 'clear': this.drawWorldScene(); this.drawClear(); break;
      case 'ember': this.drawEmber(); break;
      case 'gameover': this.drawWorldScene(); this.drawOver(); break;
      case 'bossdown': this.drawWorldScene(); this.drawHud(); this.drawBossDown(); break;
      case 'ending': this.drawEnding(); break;
      case 'credits': this.drawCredits(); break;
    }
    // full-screen transition wipe
    if (this.transition) {
      var k = this.transition.t / this.transition.dur;
      var a = k < 0.5 ? k * 2 : (1 - k) * 2;
      ctx.fillStyle = 'rgba(8,6,12,' + a.toFixed(3) + ')';
      ctx.fillRect(0, 0, VW, VH);
    }
    ctx.drawImage(this.buf.c, 0, 0, VW, VH);
  };

  /* ---------------- shared scene drawing ---------------- */
  Game.prototype.drawWorldScene = function () {
    var W = this.W, b = this.bctx, camx = this.cam.rx(), camy = this.cam.ry();
    var m = W.L.meta, bd = A.backdrop(m.theme);
    b.setTransform(1, 0, 0, 1, 0, 0);
    b.globalAlpha = 1;

    // --- sky + parallax
    if (bd.sky) b.drawImage(bd.sky.c, 0, 0);
    else { b.fillStyle = '#0b0812'; b.fillRect(0, 0, VW, VH); }
    for (var i = 0; i < bd.layers.length; i++) {
      var L = bd.layers[i];
      var ox = -((camx * L.speed) % L.w);
      if (ox > 0) ox -= L.w;
      // layers also take a little of the camera's own vertical speed, which is
      // what makes a fall feel like a fall instead of a window sliding up
      var oy = -(camy * L.speed * 0.35) % VH - this.cam.vy * L.speed * 4;
      for (var r = -1; r <= Math.ceil(VW / L.w); r++) {
        b.globalAlpha = L.alpha == null ? 1 : L.alpha;
        b.drawImage(L.c.c, Math.round(ox + r * L.w), Math.round(oy % VH));
        b.drawImage(L.c.c, Math.round(ox + r * L.w), Math.round(oy % VH) + VH);
      }
    }
    b.globalAlpha = 1;

    var frontWater = null;
    // --- static tiles
    b.save();
    b.beginPath(); b.rect(0, 0, VW, VH); b.clip();
    b.drawImage(W.render.c, -camx, -camy);

    // --- animated tiles
    for (i = 0; i < W.anim.length; i++) {
      var a = W.anim[i], sx = a.x * T - camx, sy = a.y * T - camy;
      if (sx < -24 || sy < -24 || sx > VW + 24 || sy > VH + 24) continue;
      var th = A.tiles(m.theme);
      if (a.k === 'conv') b.drawImage(th.conv[a.d][Math.floor(W.frame / 5) % 3].c, sx, sy);
      else if (a.k === 'crumb') {
        var st = W.crumble[a.y * W.w + a.x];
        if (!st || !st.gone) {
          var f = st && st.t > 0 ? (st.t < 20 ? 2 : 1) : 0;
          if (st && st.t > 0 && (st.t % 8) < 4) { b.globalAlpha = 0.6; }
          b.drawImage(th.crumb[f].c, sx, sy + 8);
          b.globalAlpha = 1;
        } else if ((W.frame % 40) < 12) {
          b.globalAlpha = 0.25; b.drawImage(th.crumb[0].c, sx, sy + 8); b.globalAlpha = 1;
        }
      }
    }

    // --- wind zones + currents (drawn as moving streaks)
    this.drawZones(b, camx, camy);
    // --- water body (behind entities)
    this.drawWater(b, W, camx, camy, false);

    // --- props / entities
    for (i = 0; i < W.ents.length; i++) this.drawEnt(b, W.ents[i], camx, camy);
    for (i = 0; i < W.checkpoints.length; i++) this.drawEnt(b, W.checkpoints[i], camx, camy);
    for (i = 0; i < W.air.length; i++) this.drawEnt(b, W.air[i], camx, camy);

    // --- moving solids
    for (i = 0; i < W.solids.length; i++) this.drawMover(b, W.solids[i], camx, camy, m.theme);
    // --- arena gate
    for (i = 0; i < W.walls.length; i++) {
      var wl = W.walls[i];
      b.save();
      b.globalAlpha = 0.5 + Math.sin(W.frame * 0.12) * 0.12;
      var g = b.createLinearGradient(wl.x - camx, 0, wl.x - camx + wl.w, 0);
      g.addColorStop(0, 'rgba(201,168,255,0)'); g.addColorStop(0.5, 'rgba(201,168,255,0.85)'); g.addColorStop(1, 'rgba(201,168,255,0)');
      b.fillStyle = g; b.fillRect(wl.x - camx, wl.y - camy, wl.w, wl.h);
      b.restore();
    }

    // --- projectiles
    for (i = 0; i < W.shots.length; i++) this.drawShot(b, W.shots[i], camx, camy);

    // --- boss + player
    if (W.boss) this.drawBoss(b, W.boss, camx, camy);
    if (this.player) this.drawPlayer(b, this.player, camx, camy);

    // --- particles
    this.parts.draw(b, camx, camy, false);
    // --- water surface in front (tints whatever is under)
    this.drawWater(b, W, camx, camy, true);
    this.parts.draw(b, camx, camy, true);

    b.restore();

    // --- weather + theme tint
    this.drawWeather(b, m);
    if (bd.tint) { b.fillStyle = bd.tint; b.fillRect(0, 0, VW, VH); }
    // vignette
    var vg = b.createRadialGradient(VW / 2, VH / 2, VH * 0.42, VW / 2, VH / 2, VH * 1.05);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(6,4,10,0.55)');
    b.fillStyle = vg; b.fillRect(0, 0, VW, VH);

    // --- damage feedback: a red edge that breathes when there is one heart
    // left, and a harder pulse on the frame something actually lands
    if (this.state === 'play' && this.lives === 1 && this.player && !this.player.dead) {
      var lp = 0.12 + Math.sin(this.t * 0.11) * 0.06;
      var rg = b.createRadialGradient(VW / 2, VH / 2, VH * 0.28, VW / 2, VH / 2, VH * 0.98);
      rg.addColorStop(0, 'rgba(255,50,35,0)');
      rg.addColorStop(1, 'rgba(255,50,35,' + lp.toFixed(3) + ')');
      b.fillStyle = rg; b.fillRect(0, 0, VW, VH);
    }
    if (this.hurtPulse > 0) {
      var hp = this.hurtPulse / 26;
      var hg = b.createRadialGradient(VW / 2, VH / 2, VH * 0.34, VW / 2, VH / 2, VH * 1.0);
      hg.addColorStop(0, 'rgba(255,60,40,0)');
      hg.addColorStop(1, 'rgba(255,60,40,' + (hp * 0.4).toFixed(3) + ')');
      b.fillStyle = hg; b.fillRect(0, 0, VW, VH);
    }
    // --- damage flash
    if (this.flash > 0) {
      b.fillStyle = 'rgba(255,90,60,' + (this.flash / 22).toFixed(3) + ')';
      b.fillRect(0, 0, VW, VH);
    }
    this.blit();
  };
  Game.prototype.blit = function () {
    this.ctx.drawImage(this.buf.c, 0, 0, VW, VH);
  };

  Game.prototype.drawWater = function (b, W, camx, camy, front) {
    for (var i = 0; i < W.pools.length; i++) {
      var p = W.pools[i];
      if (p.dry) continue;
      var x = p.x - camx, sy = p.sy - camy, w = p.w, h = p.y + p.h - p.sy;
      if (x > VW || x + w < 0 || sy > VH || sy + h < 0) continue;
      if (!front) {
        var g = b.createLinearGradient(0, sy, 0, sy + h);
        g.addColorStop(0, 'rgba(90,200,235,0.30)');
        g.addColorStop(0.5, 'rgba(30,110,160,0.42)');
        g.addColorStop(1, 'rgba(8,34,64,0.60)');
        b.fillStyle = g;
        b.beginPath();
        b.moveTo(x, sy + 3);
        for (var px2 = 0; px2 <= w; px2 += 6) {
          var wy = Math.sin((px2 + p.x + W.frame * 1.3) * 0.055) * 1.8 + Math.sin((px2 - W.frame * 0.7) * 0.13) * 1.1;
          b.lineTo(x + px2, sy + wy);
        }
        b.lineTo(x + w, sy + h); b.lineTo(x, sy + h);
        b.closePath(); b.fill();
        // surface glint
        b.strokeStyle = 'rgba(200,245,255,0.5)'; b.lineWidth = 1;
        b.beginPath();
        for (px2 = 0; px2 <= w; px2 += 6) {
          wy = Math.sin((px2 + p.x + W.frame * 1.3) * 0.055) * 1.8 + Math.sin((px2 - W.frame * 0.7) * 0.13) * 1.1;
          if (px2 === 0) b.moveTo(x, sy + wy); else b.lineTo(x + px2, sy + wy);
        }
        b.stroke();
      } else {
        b.fillStyle = 'rgba(30,120,180,0.20)';
        b.fillRect(x, sy + 2, w, h - 2);
        // caustics
        b.globalAlpha = 0.10;
        b.fillStyle = '#bff2ff';
        for (var k = 0; k < Math.min(14, w / 26); k++) {
          var cx2 = x + ((k * 53 + W.frame * 0.6) % w);
          var cy2 = sy + 8 + ((k * 31 + W.frame * 0.3) % Math.max(8, h - 10));
          b.fillRect(Math.round(cx2), Math.round(cy2), 10 - (k % 4) * 2, 1);
        }
        b.globalAlpha = 1;
      }
    }
  };
  Game.prototype.drawZones = function (b, camx, camy) {
    var W = this.W, fr = W.frame;
    for (var i = 0; i < W.winds.length; i++) {
      var z = W.winds[i];
      var x = z.x * T - camx, y = z.y * T - camy, w = z.w * T, h = z.h * T;
      if (x > VW || x + w < 0 || y > VH || y + h < 0) continue;
      b.save(); b.globalAlpha = 0.16; b.fillStyle = '#cfe4ff'; b.fillRect(x, y, w, h);
      b.globalAlpha = 0.4; b.strokeStyle = '#cfe4ff'; b.lineWidth = 1;
      var dirx = z.fx || 0, diry = z.fy || 0;
      for (var k = 0; k < 12; k++) {
        var t = (fr * (0.9 + (k % 3) * 0.3) + k * 71) % (w + 30) - 15;
        var yy = y + 6 + ((k * 47) % (h - 8));
        var xx = x + (dirx >= 0 ? t : w - t);
        b.beginPath();
        b.moveTo(xx, yy); b.lineTo(xx + (dirx >= 0 ? 9 : -9), yy + (diry < 0 ? -3 : diry > 0 ? 3 : 0));
        b.stroke();
      }
      b.restore();
    }
    for (i = 0; i < W.currents.length; i++) {
      var c = W.currents[i];
      x = c.x * T - camx; y = c.y * T - camy; w = c.w * T; h = c.h * T;
      if (x > VW || x + w < 0 || y > VH || y + h < 0) continue;
      b.save(); b.globalAlpha = 0.3; b.strokeStyle = '#8ef0ff';
      for (k = 0; k < 8; k++) {
        var t2 = (fr * 0.8 + k * 37) % (h + 20) - 10;
        b.beginPath();
        b.moveTo(x + 4 + (k * 6) % Math.max(6, w - 8), y + h - t2);
        b.lineTo(x + 4 + (k * 6) % Math.max(6, w - 8), y + h - t2 - 8);
        b.stroke();
      }
      b.restore();
    }
  };

  /* ---------------- entity drawing ---------------- */
  Game.prototype.drawEnt = function (b, e, camx, camy) {
    var P = A.props(), M = A.creatures(), W = this.W;
    var x = Math.round((e.x != null ? e.x : 0) - camx), y = Math.round((e.y != null ? e.y : 0) - camy);
    var fr = W.frame;
    function off(o) { return x < -o || y < -o || x > VW + o || y > VH + o; }
    switch (e.kind || e.constructor.name) {
      case 'mote':
        if (off(20)) return;
        b.drawImage(P.mote[Math.floor(fr * 0.2 + e.t * 0.1) % P.mote.length].c, x - 6, y - 6 + Math.sin(fr * 0.06 + e.t) * 1.5);
        break;
      case 'core':
        if (off(26)) return;
        b.save();
        b.globalAlpha = 0.5 + Math.sin(fr * 0.09) * 0.2;
        b.drawImage(A.glow('rgba(255,140,40,0.55)', 18).c, x - 18, y - 18);
        b.restore();
        b.drawImage(P.core.c, x - 8, y - 8 + Math.sin(fr * 0.05 + e.t) * 2);
        break;
      case 'shard':
        if (off(34)) return;
        b.save();
        b.globalAlpha = 0.55 + Math.sin(fr * 0.07) * 0.18;
        b.drawImage(A.glow('rgba(255,210,87,0.6)', 30).c, x - 30, y - 30);
        b.restore();
        b.drawImage(P.shard[Math.floor(fr * 0.13) % P.shard.length].c, x - 11, y - 11 + Math.sin(fr * 0.045) * 2.5);
        break;
      case 'lantern':
        if (off(40)) return;
        var li = e.on ? 1 + (Math.floor(fr * 0.14) % 3) : 0;
        if (e.on) {
          b.save(); b.globalAlpha = 0.42 + Math.sin(fr * 0.07) * 0.1;
          b.drawImage(A.glow('rgba(255,190,90,0.6)', 26).c, x - 26, y - 40);
          b.restore();
        }
        b.drawImage(P.lantern[li].c, x - 9, y - P.lantern[0].h);
        break;
      case 'cap':
        if (off(24)) return;
        b.drawImage(P.cap[e.push > 1.5 ? 2 : e.push > 0.3 ? 1 : 0].c, x, y + 3 - (e.push > 0 ? 3 : 0));
        break;
      case 'sign':
        if (off(60)) return;
        b.drawImage(P.sign.c, x - 1, y - 4);
        if (e.show > 4) {
          var al = Math.min(1, e.show / 18);
          b.save(); b.globalAlpha = al;
          var w = 0, i;
          for (i = 0; i < e.lines.length; i++) w = Math.max(w, F.measure(e.lines[i], 1));
          var bx = clamp(x - 6, 4, VW - w - 14), by = clamp(y - 14 - e.lines.length * 9 - 8, 4, VH - 30);
          b.fillStyle = 'rgba(14,10,20,0.86)'; b.fillRect(bx - 4, by - 4, w + 10, e.lines.length * 9 + 9);
          b.strokeStyle = '#6f5f78'; b.strokeRect(bx - 4.5, by - 4.5, w + 11, e.lines.length * 9 + 10);
          for (i = 0; i < e.lines.length; i++) F.text(b, e.lines[i], bx, by + i * 9, PAL.paper, 1);
          b.restore();
        }
        break;
      case 'steam':
        if (off(90)) return;
        b.drawImage(P.vent.c, x - 2, y);
        if (e.warn) {
          b.save(); b.globalAlpha = 0.35 + Math.sin(fr * 0.5) * 0.25;
          b.fillStyle = '#ffd7a0'; b.fillRect(x + 2, y - 4, 12, 3);
          b.restore();
        }
        break;
      case 'gear':
        if (off(e.r + 12)) return;
        var gspin = PL.art.gear(Math.round(e.r), '#8d7b84', '#4a4046');
        b.save();
        b.translate(Math.round(e.x - camx), Math.round(e.y - camy));
        b.rotate(e.a);
        b.drawImage(gspin.c, -e.r - 1, -e.r - 1);
        b.restore();
        break;
      case 'bolt':
        if (off(60)) return;
        var bx2 = e.x - camx, by2 = e.y - camy;
        if (e.warn) {
          b.save(); b.globalAlpha = 0.25 + Math.sin(fr * 0.6) * 0.2;
          b.fillStyle = '#ffe479'; b.fillRect(bx2 + 2, by2, 12, e.h);
          b.globalAlpha = 0.9;
          for (var q = 0; q < e.h; q += 16) b.drawImage(P.boltWarn.c, bx2, by2 + q);
          b.restore();
        }
        if (e.strike) {
          b.save();
          b.globalAlpha = 0.9;
          var seg = 0;
          for (q = 0; q < e.h; q += 8) {
            var jx = Math.sin((q * 0.7) + fr * 1.4) * 3;
            b.fillStyle = '#fff6c8'; b.fillRect(bx2 + 4 + jx, by2 + q, 4, 9);
            b.fillStyle = 'rgba(255,228,121,0.5)'; b.fillRect(bx2 + jx, by2 + q, 12, 9);
            seg++;
          }
          b.restore();
        }
        break;
      case 'air':
        if (off(30)) return;
        b.save(); b.globalAlpha = 0.5;
        b.drawImage(P.airPocket.c, x - 12, y - 8 + Math.sin(fr * 0.05 + e.t) * 1);
        b.restore();
        break;
      case 'Rind':
      case 'rind':
        if (off(30)) return;
        b.save();
        if (e.face > 0) { b.translate(x + e.w, y); b.scale(-1, 1); } else { b.translate(x, y); }
        b.drawImage(M.rind[Math.floor(e.anim * 0.16) % M.rind.length].c, -3, -3);
        b.restore();
        break;
      case 'Bat':
      case 'bat':
        if (off(30)) return;
        b.save();
        if (e.face > 0) { b.translate(x + e.w, y); b.scale(-1, 1); } else { b.translate(x, y); }
        b.drawImage(M.bat[Math.floor(e.anim * 0.32) % M.bat.length].c, -2, -3);
        b.restore();
        break;
      case 'Burr':
      case 'burr':
        if (off(30)) return;
        // the tell: the shell lights up from the inside while it cramps open
        if (e.aim > 0) {
          b.save(); b.globalAlpha = 0.3 + e.aim * 0.55;
          b.drawImage(A.glow('rgba(255,95,45,0.8)', 16).c, x - 7, y - 7);
          b.restore();
          if (e.aim > 0.86 && (fr % 4) < 2) A.px(b, x + 3, y + 3, 6, 6, '#fff6c8');
        }
        b.save();
        b.translate(x, y);
        if (e.face > 0) { b.translate(e.w, 0); b.scale(-1, 1); }
        b.drawImage(M.burr[e.open ? (2 + (Math.floor(fr * 0.2) % 2)) : (Math.floor(fr * 0.08) % 2)].c, -2, -2);
        b.restore();
        break;
      case 'Drone':
      case 'drone':
        if (off(40)) return;
        // the tell: the eye goes red and a hairline shows the line it will fire
        if (e.aim > 0.15) {
          var p2 = this.player;
          b.save(); b.globalAlpha = 0.18 + e.aim * 0.34; b.strokeStyle = '#ff5b3a'; b.lineWidth = 1;
          b.beginPath(); b.moveTo(x + e.w / 2, y + e.h / 2);
          b.lineTo(x + e.w / 2 + (p2.centerX() - (e.x + e.w / 2)) * clamp(e.aim, 0, 1),
            y + e.h / 2 + (p2.centerY() - (e.y + e.h / 2)) * clamp(e.aim, 0, 1));
          b.stroke();
          b.globalAlpha = 0.5 + e.aim * 0.5;
          b.fillStyle = '#ff5b3a'; b.fillRect(Math.round(x + e.w / 2) - 1, Math.round(y + e.h / 2) - 1, 3, 3);
          b.restore();
        }
        b.save();
        b.translate(x, y);
        if (e.face > 0) { b.translate(e.w, 0); b.scale(-1, 1); }
        b.drawImage(M.drone[Math.floor(e.anim * 0.2) % M.drone.length].c, -1, -2);
        b.restore();
        break;
      case 'Bell':
      case 'bell':
        if (off(34)) return;
        b.save();
        b.globalAlpha = 0.75;
        b.drawImage(A.glow('rgba(142,240,255,0.5)', 20).c, x - 10, y - 8);
        b.globalAlpha = 1;
        b.translate(x, y);
        if (e.face > 0) { b.translate(e.w, 0); b.scale(-1, 1); }
        b.drawImage(M.bell[Math.floor(e.anim * 0.12) % M.bell.length].c, -2, -2);
        b.restore();
        break;
    }
  };

  Game.prototype.drawMover = function (b, s, camx, camy, theme) {
    var x = Math.round(s.x - camx), y = Math.round(s.y - camy);
    if (x > VW + 40 || y > VH + 40 || x + s.w < -40 || y + s.h < -40) return;
    if (s.kind === 'piston') {
      A.px(b, x - 1, y - 22, 3, 24, '#4a4046');
      A.px(b, x + s.w - 2, y - 22, 3, 24, '#4a4046');
      A.px(b, x, y, s.w, s.h, '#8d7b84');
      A.px(b, x, y, s.w, 3, '#c9b6bf');
      A.px(b, x, y + s.h - 3, s.w, 3, '#3b3338');
      A.px(b, x + 2, y + 4, 3, 3, '#ffb14a');
      A.px(b, x + s.w - 5, y + 4, 3, 3, '#ffb14a');
      // hazard stripes
      for (var i = 0; i < s.w; i += 8) A.px(b, x + i, y + s.h - 6, 4, 2, i % 16 ? '#ffb14a' : '#2a222a');
    } else {
      A.px(b, x, y, s.w, s.h - 3, '#6f5f78');
      A.px(b, x, y, s.w, 3, theme === 'tide' ? '#8ef0ff' : '#ffe9a0');
      A.px(b, x, y + s.h - 3, s.w, 3, '#241c2c');
      A.px(b, x + 2, y + 5, s.w - 4, 1, 'rgba(255,255,255,0.12)');
      for (i = 0; i < s.w; i += 10) A.px(b, x + i + 2, y + s.h - 2, 3, 2, '#3b3338');
    }
  };

  Game.prototype.drawShot = function (b, s, camx, camy) {
    var x = Math.round(s.x - camx), y = Math.round(s.y - camy);
    if (x < -10 || y < -10 || x > VW + 10 || y > VH + 10) return;
    if (s.kind === 'orb') {
      b.save(); b.globalAlpha = 0.6; b.drawImage(A.glow('rgba(201,168,255,0.7)', 12).c, x - 12, y - 12); b.restore();
      A.ell(b, x, y, 5, 5, '#8a6ad0'); A.ell(b, x, y, 2.6, 2.6, '#e6dcff');
    } else if (s.kind === 'zap') {
      A.px(b, x - 2, y - 1, 5, 3, '#ff9a6a'); A.px(b, x - 1, y - 2, 3, 5, '#ffe9a0');
    } else {
      A.px(b, x - 2, y - 2, 4, 4, '#ffb14a'); A.px(b, x - 1, y - 1, 2, 2, '#fff6c8');
    }
  };

  Game.prototype.drawBoss = function (b, B, camx, camy) {
    var M = A.creatures(), fr = this.W.frame;
    var x = Math.round(B.x + B.w / 2 - camx), y = Math.round(B.y + B.h / 2 - camy);
    if (x < -80 || y < -80 || x > VW + 80 || y > VH + 80) return;
    b.save();
    if (B.hitFlash > 0 && (fr % 4) < 2) b.globalAlpha = 0.55;
    if (B.charge > 0.05) {
      b.save(); b.globalAlpha = 0.3 + B.charge * 0.4;
      b.drawImage(A.glow('rgba(255,228,121,0.7)', 46).c, x - 46, y - 46);
      b.restore();
    }
    if (B.dead) { b.translate(x, y); b.rotate(Math.sin(fr * 0.05) * 0.2); b.translate(-x, -y); }
    var img = B.dead ? M.mothHurt : (B.charge > 0.05 ? M.mothCharge[Math.floor(fr * 0.3) % 2] :
      (B.hitFlash > 0 ? M.mothHurt : M.moth[Math.floor(fr * 0.35) % M.moth.length]));
    b.save();
    b.translate(x, y);
    if (B.face > 0) b.scale(-1, 1);
    b.drawImage(img.c, -38, -30);
    b.restore();
    b.restore();
  };

  Game.prototype.drawPlayer = function (b, p, camx, camy) {
    var PF = A.playerFrames(), fr = this.W.frame;
    var name = p.frameName;
    var set = PF[name] || PF.idle;
    var img = Array.isArray(set) ? set[Math.floor(p.anim) % set.length] : set;
    var blink = p.inv > 0 && (fr % 6) < 3;
    var x = Math.round(p.x + p.w / 2 - camx), y = Math.round(p.y + p.h - camy);
    if (blink) return;
    // tail glow
    b.save();
    b.globalAlpha = p.dashT > 0 ? 0.85 : 0.45 + Math.sin(fr * 0.1) * 0.12;
    var gl = A.glow(p.dead ? 'rgba(90,90,110,0.6)' : 'rgba(255,140,40,0.55)', 22);
    b.drawImage(gl.c, x - 22 - p.face * 5, y - 15 - 22);
    b.restore();
    // shadow
    b.save();
    b.globalAlpha = 0.25; b.fillStyle = '#000';
    var gy = this.groundBelow(p);
    if (gy != null) {
      var d = clamp(1 - (gy - p.feetY()) / 90, 0.2, 1);
      b.fillRect(Math.round(x - 5 * d), Math.round(gy - camy), Math.round(10 * d), 2);
    }
    b.restore();
    b.save();
    b.translate(x, y);
    if (p.face < 0) b.scale(-1, 1);
    // squash on landing, stretch on take-off and dash, all anchored on the feet
    var sq = p.squash || 0, st = p.stretch || 0;
    if (sq > 0.02 || st > 0.02) b.scale(1 + sq * 0.26 - st * 0.18, 1 - sq * 0.30 + st * 0.28);
    if (p.dead) b.rotate(Math.min(1.4, p.deadT * 0.05));
    b.drawImage(img.c, -13, -img.h + 3);
    b.restore();
    // water head-line
    if (this.W.inWater(p.centerX(), p.y + 3)) {
      b.save(); b.globalAlpha = 0.5; b.fillStyle = '#bff2ff';
      var wy = p.y + 4;
      for (var i = -6; i <= 6; i += 2) {
        b.fillRect(Math.round(p.x + p.w / 2 + i - camx), Math.round(wy - camy + Math.sin((fr + i * 4) * 0.3) * 1), 2, 1);
      }
      b.restore();
    }
  };
  Game.prototype.groundBelow = function (p) {
    for (var d = 1; d < 60; d++) {
      var ty = Math.floor((p.feetY() + d) / 16);
      if (this.W.isSolid(Math.floor(p.centerX() / 16), ty)) return ty * 16;
    }
    return null;
  };

  /* ---------------- weather ---------------- */
  Game.prototype.updateWeather = function () {
    var m = this.state === 'title' ? { amb: 'ember' } : (this.W ? this.W.L.meta : null);
    if (!m) return;
    var w = this.weather, need = { pollen: 26, ember: 34, bubble: 26, rain: 90 }[m.amb] || 0;
    while (w.length < need) w.push(this.mkDrop(m.amb));
    for (var i = 0; i < w.length; i++) {
      var d = w[i];
      d.t++;
      if (m.amb === 'rain') { d.x += d.vx; d.y += d.vy; if (d.y > VH) { d.y = -8; d.x = rand(-40, VW); } }
      else if (m.amb === 'bubble') { d.y -= d.vy; d.x += Math.sin(d.t * 0.03) * 0.35; if (d.y < -8) { d.y = VH + 8; d.x = rand(0, VW); } }
      else if (m.amb === 'ember') { d.y -= d.vy; d.x += Math.sin(d.t * 0.02 + d.s) * 0.45; if (d.y < -8) { d.y = VH + 6; d.x = rand(0, VW); d.l = rand(20, 90); } }
      else { d.x += d.vx; d.y += Math.sin(d.t * 0.015 + d.s) * 0.14; if (d.x > VW + 8) d.x = -8; if (d.x < -8) d.x = VW + 8; }
    }
  };
  Game.prototype.mkDrop = function (amb) {
    return {
      x: rand(0, VW), y: rand(0, VH), t: rand(0, 300), s: rand(0, 9),
      vx: amb === 'rain' ? 1.6 : rand(-0.15, 0.15),
      vy: amb === 'rain' ? rand(7, 11) : amb === 'bubble' ? rand(0.25, 0.8) : rand(0.2, 0.7),
      l: randi(6, 14), c: amb === 'pollen' ? '#ffe9a0' : amb === 'ember' ? '#ffb14a' : amb === 'bubble' ? '#bff2ff' : '#cfe4ff'
    };
  };
  Game.prototype.drawWeather = function (b, m) {
    var w = this.weather;
    if (!w.length) return;
    b.save();
    for (var i = 0; i < w.length; i++) {
      var d = w[i];
      if (m.amb === 'rain') {
        b.globalAlpha = 0.28; b.strokeStyle = d.c; b.lineWidth = 1;
        b.beginPath(); b.moveTo(d.x, d.y); b.lineTo(d.x - 2.4, d.y - d.l); b.stroke();
      } else if (m.amb === 'bubble') {
        b.globalAlpha = 0.30; b.strokeStyle = d.c;
        b.beginPath(); b.arc(d.x, d.y, 1.6, 0, TAU); b.stroke();
      } else if (m.amb === 'ember') {
        b.globalAlpha = 0.35 + Math.sin(d.t * 0.08) * 0.2; b.fillStyle = d.c;
        b.fillRect(Math.round(d.x), Math.round(d.y), 2, 2);
      } else {
        b.globalAlpha = 0.25 + Math.sin(d.t * 0.05) * 0.15; b.fillStyle = d.c;
        b.fillRect(Math.round(d.x), Math.round(d.y), 1, 1);
      }
    }
    b.restore();
  };

  /* ==================================================================== */
  /*                                 HUD                                   */
  /* ==================================================================== */
  Game.prototype.drawHud = function () {
    var b = this.bctx, p = this.player, W = this.W, m = W.L.meta;
    b.save();
    // hearts, all of them, empty or not: you can see exactly what a hit costs
    var cap = Math.max(3, this.maxHearts());
    if (this.lives === 1 && this.state === 'play') {
      var lp2 = 0.25 + Math.sin(this.t * 0.14) * 0.18;
      b.save(); b.globalAlpha = lp2; b.fillStyle = '#ff4a34';
      b.fillRect(3, 3, cap * 13 + 4, 12); b.restore();
    }
    for (var i = 0; i < cap; i++) b.drawImage(A.heart(i < this.lives).c, 6 + i * 13, 6);
    if (this.lives > cap) F.text(b, 'X' + this.lives, 6 + cap * 13 + 1, 8, PAL.paper, 1);

    // motes
    F.icon(b, 'spark', 7, 21, PAL.warm, 1);
    F.text(b, W.motes + '/' + W.motesTotal, 17, 21, PAL.paper, 1);
    if (p.combo > 2) F.text(b, 'X' + p.combo, 17 + F.measure(W.motes + '/' + W.motesTotal, 1) + 5, 21, PAL.amber, 1);

    // abilities
    for (i = 0; i < 4; i++) {
      var on = this.abi > i;
      var ax = 6 + i * 9, ay = 33;
      b.fillStyle = on ? EMBERS[i].col : 'rgba(255,255,255,0.14)';
      b.beginPath(); b.moveTo(ax + 3, ay); b.lineTo(ax + 6, ay + 4); b.lineTo(ax + 3, ay + 8); b.lineTo(ax, ay + 4); b.closePath(); b.fill();
    }

    // level + time, centred
    F.text(b, m.name, VW / 2, 6, 'rgba(255,233,160,0.85)', 1, { align: 'center' });
    F.text(b, fmtTime(this.levelTime), VW / 2, 16, 'rgba(255,233,160,0.55)', 1, { align: 'center' });
    if (this.assistOn()) F.text(b, 'ASSIST', VW / 2, 26, 'rgba(201,168,255,0.65)', 1, { align: 'center' });

    // score
    F.text(b, pad6(this.score), VW - 6, 6, PAL.paper, 1, { align: 'right' });
    F.text(b, 'BEST ' + pad6(Math.max(this.best, this.score)), VW - 6, 16, 'rgba(255,233,160,0.45)', 1, { align: 'right' });

    // breath
    if (p.breath < PL.PHYS.BREATH) {
      var bw = 70, bx = VW / 2 - bw / 2, by = VH - 16;
      var k = clamp(p.breath / PL.PHYS.BREATH, 0, 1);
      b.fillStyle = 'rgba(10,8,16,0.6)'; b.fillRect(bx - 1, by - 1, bw + 2, 6);
      b.fillStyle = k < 0.25 ? (W.frame % 20 < 10 ? PAL.red : PAL.rose) : PAL.cool;
      b.fillRect(bx, by, Math.round(bw * k), 4);
      F.text(b, 'AIR', bx - 18, by - 1, 'rgba(191,242,255,0.7)', 1);
    }
    // tide indicator
    if (m.tide) {
      var th = 34, tx = VW - 14, ty = VH - 12 - th;
      var kk = (Math.sin(W.frame * TAU / m.tide.period) + 1) / 2;
      b.fillStyle = 'rgba(10,8,16,0.6)'; b.fillRect(tx, ty, 6, th);
      b.fillStyle = 'rgba(90,200,235,0.75)'; b.fillRect(tx, ty + th * (1 - kk), 6, th * kk);
      F.text(b, 'TIDE', tx - 4, ty - 10, 'rgba(191,242,255,0.6)', 1, { align: 'center' });
    }
    // wind indicator
    if (m.wind) {
      var wk = Math.sin(W.frame * TAU / m.wind.period);
      // dodge the Voltrax health bar sitting in the same strip
      var bossBar = (this.bossActive || this.bossDown) && W.boss;
      var wx = bossBar ? 6 : VW / 2, wy = VH - 26;
      b.save(); b.globalAlpha = 0.7;
      F.text(b, (wk > 0 ? '>>>' : '<<<') + ' WIND ' + (Math.abs(wk) > 0.6 ? 'STRONG' : 'SOFT'), wx, wy, '#cfe4ff', 1, { align: bossBar ? 'left' : 'center' });
      b.restore();
    }
    // boss bar
    if ((this.bossActive || this.bossDown) && W.boss) this.drawBossBar(b);

    // level tip (first few seconds)
    if (this.state === 'play' && this.levelTime < 330 && m.tip) {
      var al = this.levelTime < 270 ? 1 : (330 - this.levelTime) / 60;
      b.save(); b.globalAlpha = al;
      F.text(b, m.tip, VW / 2, VH - 44, PAL.paper, 1, { align: 'center', shadow: PAL.ink });
      b.restore();
    }
    // banner (never behind a menu: it would collide with the options text)
    if (this.bannerMsg && this.state === 'play') {
      var bm = this.bannerMsg, a2 = bm.t < 12 ? bm.t / 12 : bm.t > bm.life - 30 ? (bm.life - bm.t) / 30 : 1;
      b.save(); b.globalAlpha = clamp(a2, 0, 1);
      F.text(b, bm.text, VW / 2, 58, bm.col, 2, { align: 'center', shadow: PAL.ink, shadowDy: 1 });
      b.restore();
    }
    // checkpoint hint at the bottom
    if (this.state === 'play' && this.levelTime < 200 && !this.bossActive) {
      b.globalAlpha = clamp((200 - this.levelTime) / 60, 0, 1) * 0.8;
      F.text(b, 'ESC/START PAUSE   R RESTART   M MUTE', VW / 2, VH - 12, PAL.dim, 1, { align: 'center' });
      b.globalAlpha = 1;
    }
    b.restore();
    this.blit();
  };
  Game.prototype.drawBossBar = function (b) {
    var B = this.W.boss, bw = 180, bx = VW / 2 - bw / 2, by = VH - 30;
    F.text(b, 'VOLTRAX', VW / 2, by - 11, PAL.lilac, 1, { align: 'center', shadow: PAL.ink });
    b.fillStyle = 'rgba(10,8,16,0.7)'; b.fillRect(bx - 2, by - 2, bw + 4, 10);
    for (var i = 0; i < B.maxhp; i++) {
      var seg = (bw - 6) / B.maxhp;
      var alive = i < B.hp;
      b.fillStyle = alive ? (B.hitFlash > 0 ? '#fff6c8' : '#c9a8ff') : 'rgba(255,255,255,0.10)';
      b.fillRect(bx + i * seg + 1, by, Math.round(seg - 2), 6);
    }
    b.strokeStyle = '#6f5f78'; b.strokeRect(bx - 2.5, by - 2.5, bw + 5, 11);
  };

  /* ==================================================================== */
  /*                          SCREENS / CARDS                              */
  /* ==================================================================== */
  Game.prototype.paper = function (b, alpha) {
    b.fillStyle = 'rgba(9,7,14,' + (alpha == null ? 0.82 : alpha) + ')';
    b.fillRect(0, 0, VW, VH);
  };
  Game.prototype.frameBox = function (b, x, y, w, h, col) {
    b.fillStyle = 'rgba(14,11,22,0.9)'; b.fillRect(x, y, w, h);
    b.strokeStyle = col || '#6f5f78'; b.lineWidth = 1;
    b.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    b.strokeStyle = 'rgba(255,233,160,0.22)';
    b.strokeRect(x + 3.5, y + 3.5, w - 7, h - 7);
  };
  Game.prototype.menuDraw = function (b, items, i, cx, y0, gap, sc) {
    sc = sc || 1;
    for (var n = 0; n < items.length; n++) {
      var sel = n === i, yy = y0 + n * gap;
      if (sel) {
        var pulse = 0.72 + Math.sin(this.t * 0.12) * 0.14;
        b.fillStyle = 'rgba(255,177,74,' + (pulse * 0.22).toFixed(3) + ')';
        var w = F.measure(items[n], sc) + 16;
        b.fillRect(Math.round(cx - w / 2), yy - 3, w, F.FH * sc + 6);
        F.icon(b, 'right', cx - w / 2 - 9, yy + 1, PAL.warm, sc);
      }
      F.text(b, items[n], cx, yy, sel ? PAL.warm : PAL.dim, sc, { align: 'center', shadow: sel ? null : PAL.ink });
    }
  };

  Game.prototype.drawTitle = function () {
    var b = this.bctx;
    b.setTransform(1, 0, 0, 1, 0, 0);
    // sky
    var g = b.createLinearGradient(0, 0, 0, VH);
    g.addColorStop(0, '#1a1230'); g.addColorStop(0.45, '#3a1c3a'); g.addColorStop(0.75, '#7a2f24'); g.addColorStop(1, '#1a0f18');
    b.fillStyle = g; b.fillRect(0, 0, VW, VH);
    // distant forge glow
    b.save(); b.globalAlpha = 0.5 + Math.sin(this.t * 0.02) * 0.1;
    b.drawImage(A.glow('rgba(255,140,40,0.55)', 90).c, VW / 2 - 90, VH * 0.62 - 90);
    b.restore();
    // hills
    b.fillStyle = '#241526';
    for (var i = 0; i < VW; i += 4) {
      var h = 40 + Math.sin(i * 0.011) * 16 + Math.sin(i * 0.031 + 2) * 8;
      b.fillRect(i, VH - h, 4, h);
    }
    b.fillStyle = '#150d18';
    for (i = 0; i < VW; i += 4) {
      var h2 = 22 + Math.sin(i * 0.02 + 5) * 9;
      b.fillRect(i, VH - h2, 4, h2);
    }
    this.drawWeather(b, { amb: 'ember' });

    // title
    var ty = 42;
    F.text(b, 'EMBERLING', VW / 2 + 2, ty + 3, 'rgba(0,0,0,0.55)', 6, { align: 'center' });
    F.text(b, 'EMBERLING', VW / 2, ty, PAL.paper, 6, { align: 'center' });
    b.save();
    b.globalAlpha = 0.35 + Math.sin(this.t * 0.03) * 0.12;
    F.text(b, 'EMBERLING', VW / 2, ty, PAL.warm, 6, { align: 'center', glow: '#ff8a2a', glowBlur: 10 });
    b.restore();
    F.text(b, 'A FOUR-EMBER WALK', VW / 2, ty + 46, PAL.amber, 1, { align: 'center' });

    // Pip sitting on a rock at the bottom right
    var PF = A.playerFrames();
    var idle = PF.idle[Math.floor(this.titlePip * 3) % PF.idle.length];
    b.save();
    b.globalAlpha = 0.5;
    b.drawImage(A.glow('rgba(255,140,40,0.5)', 34).c, VW - 92, VH - 92);
    b.restore();
    b.save();
    b.translate(VW - 62, VH - 40);
    b.scale(2, 2);
    b.drawImage(idle.c, -13, -idle.h + 3);
    b.restore();
    b.fillStyle = '#150d18'; b.fillRect(VW - 100, VH - 30, 100, 30);

    // menu
    if (!this.menu) this.menu = { i: 0, items: ['START', 'HOW TO PLAY', 'ERASE RECORD'] };
    this.menuDraw(b, this.menu.items, this.menu.i, 108, 138, 16, 2);

    // record + pad
    F.text(b, 'BEST ' + pad6(this.best), 108, 200, PAL.paper, 1, { align: 'center' });
    if (V.save.best) F.text(b, 'FOUR EMBERS WAIT IN THE DARK', 108, 212, PAL.dim, 1, { align: 'center' });
    var foot = 'KEYS: ARROWS/WASD  SPACE JUMP  X DASH';
    F.text(b, foot, VW / 2, VH - 24, PAL.dim, 1, { align: 'center' });
    var padTxt = this.padSeen ? (shortPad(this.padName) + ' READY') : 'PAD: CONNECT AN 8BITDO AND PRESS ANY BUTTON';
    F.text(b, padTxt, VW / 2, VH - 13, this.padSeen ? PAL.cool : 'rgba(154,134,168,0.6)', 1, { align: 'center' });
    if (this.padNote > 0) {
      b.globalAlpha = clamp(this.padNote / 60, 0, 1);
      F.text(b, 'CONTROLLER FOUND', VW / 2, VH - 46, PAL.warm, 1, { align: 'center' });
      b.globalAlpha = 1;
    }
    if (!PL.audio.ready()) F.text(b, 'CLICK OR PRESS TO WAKE THE SOUND', VW / 2, 30, 'rgba(255,233,160,0.5)', 1, { align: 'center' });
    this.blit();
  };

  Game.prototype.drawHelp = function () {
    var b = this.bctx;
    this.paper(b, 0.92);
    F.text(b, 'HOW TO PLAY', VW / 2, 14, PAL.warm, 2, { align: 'center' });
    F.text(b, 'PAGE ' + (this.helpPage + 1) + '/3', VW - 12, 18, PAL.dim, 1, { align: 'right' });
    var lines;
    if (this.helpPage === 0) {
      lines = [
        ['MOVE', 'ARROWS / WASD      D-PAD + LEFT STICK'],
        ['JUMP / CONFIRM', 'SPACE  Z  K              A BUTTON'],
        ['DASH', 'X  J  SHIFT          X, Y, LB OR RB'],
        ['PAUSE', 'ESC  P               START'],
        ['BACK', 'ESC  B  BACKSPACE     B BUTTON'],
        ['MUTE / FULLSCREEN', 'M  (PAD: SELECT)   F']
      ];
    } else if (this.helpPage === 1) {
      lines = [
        ['THE WALK', 'Pip carries the last spark of the Sunforge'],
        ['', 'through four places. Touch the sun shard at the'],
        ['', 'end of each one to move on.'],
        ['HEARTS', 'You have four. A hit takes one, knocks you back'],
        ['', 'and gives you a second of grace - but you keep the ground.'],
        ['LANTERNS', 'A lit lantern is a save point. It also tops the'],
        ['', 'hearts back up, so find one before a hard room.'],
        ['SENDING YOU BACK', 'Only a pit, a piston, or a drowned breath']
      ];
    } else {
      lines = [
        ['VERDANT', 'DOUBLE JUMP - press jump again in mid-air'],
        ['CINDER', 'DASH - break a fall sideways, smash burrs'],
        ['TIDE', 'WIND STEP - hold jump to glide, dash refunds'],
        ['TELLS', 'A burr cramps, a drone glows red, a bolt hums:'],
        ['', 'that is the warning, and it is always fair.'],
        ['JUMPING', 'Jump a touch late and Pip still finds the ledge.'],
        ['', 'Let go early for a small hop, hold for a big one.'],
        ['STUCK?', 'PAUSE has assist switches. Off by default.']
      ];
    }
    for (var i = 0; i < lines.length; i++) {
      var y = 46 + i * 19;
      F.text(b, lines[i][0], 30, y, lines[i][0] ? PAL.paper : PAL.dim, 1);
      F.text(b, lines[i][1], 150, y, PAL.amber, 1);
    }
    if (this.helpPage === 0) {
      // draw the little controller
      b.save();
      b.strokeStyle = '#6f5f78'; b.lineWidth = 1;
      b.strokeRect(150.5, 178.5, 148, 60);
      F.text(b, '8BITDO ULTIMATE 2 (USB RECEIVER)', 154, 184, PAL.dim, 1);
      F.text(b, 'LEFT STICK / D-PAD   MOVE', 156, 198, PAL.paper, 1);
      F.text(b, 'A JUMP   X/Y/LB/RB DASH', 156, 210, PAL.paper, 1);
      F.text(b, 'START PAUSE   B BACK', 156, 222, PAL.paper, 1);
      b.restore();
    }
    F.text(b, 'LEFT/RIGHT OR A TO TURN   B TO GO BACK', VW / 2, VH - 16, PAL.dim, 1, { align: 'center' });
    this.blit();
  };

  Game.prototype.drawIntro = function () {
    var b = this.bctx, m = this.W.L.meta;
    this.paper(b, clamp(this.stateT / 20, 0, 0.88));
    var th = A.THEMES[m.theme];
    F.text(b, 'LEVEL ' + m.id, VW / 2, 40, PAL.dim, 1, { align: 'center' });
    F.text(b, m.name, VW / 2, 58, PAL.paper, 3, { align: 'center', shadow: PAL.ink, shadowDy: 2 });
    b.fillStyle = th.accent || PAL.warm;
    b.fillRect(VW / 2 - 60, 88, 120, 1);
    F.text(b, m.verse, VW / 2, 104, PAL.warm, 1, { align: 'center' });
    F.text(b, m.sub, VW / 2, 118, PAL.dim, 1, { align: 'center' });
    F.text(b, m.hint, VW / 2, 146, PAL.paper, 1, { align: 'center' });

    // abilities you carry
    F.text(b, 'CARRYING', VW / 2, 176, PAL.dim, 1, { align: 'center' });
    var names = [];
    for (var i = 0; i < 4; i++) if (this.abi > i) names.push(EMBERS[i].ability);
    F.text(b, names.length ? names.join('  ') : 'ONLY YOUR TAIL', VW / 2, 190, names.length ? PAL.amber : PAL.dim, 1, { align: 'center' });

    if (this.stateT > 24) {
      b.globalAlpha = 0.6 + Math.sin(this.t * 0.1) * 0.3;
      F.text(b, 'A / SPACE TO BEGIN', VW / 2, 232, PAL.paper, 1, { align: 'center' });
      b.globalAlpha = 1;
    }
    F.text(b, 'B FOR THE TITLE', VW / 2, 252, 'rgba(154,134,168,0.6)', 1, { align: 'center' });
    this.blit();
  };

  Game.prototype.drawCut = function () {
    var b = this.bctx, c = this.cut;
    var a = c.t < 16 ? c.t / 16 : c.t > c.dur - 20 ? (c.dur - c.t) / 20 : 1;
    b.save();
    b.globalAlpha = clamp(a, 0, 1) * 0.72;
    b.fillStyle = '#0b0812'; b.fillRect(0, VH / 2 - 42, VW, 84);
    b.globalAlpha = clamp(a, 0, 1);
    b.fillStyle = PAL.lilac; b.fillRect(0, VH / 2 - 42, VW, 1); b.fillRect(0, VH / 2 + 41, VW, 1);
    if (c.kind === 'bossintro') {
      F.text(b, 'VOLTRAX', VW / 2, VH / 2 - 24, PAL.lilac, 4, { align: 'center', shadow: PAL.ink, shadowDy: 2 });
      F.text(b, 'THE STORM MOTH', VW / 2, VH / 2 + 6, PAL.paper, 1, { align: 'center' });
      F.text(b, 'SITTING ON THE LAST EMBER', VW / 2, VH / 2 + 20, PAL.dim, 1, { align: 'center' });
    }
    b.restore();
    this.blit();
  };

  Game.prototype.drawPause = function () {
    var b = this.bctx;
    this.paper(b, 0.72);
    F.text(b, 'PAUSED', VW / 2, 30, PAL.paper, 3, { align: 'center', shadow: PAL.ink, shadowDy: 2 });
    F.text(b, 'THE WORLD IS HOLDING ITS BREATH', VW / 2, 58, PAL.dim, 1, { align: 'center' });
    if (this.menu) {
      var items = this.menu.items, sel0 = this.menu.i;
      for (var n = 0; n < items.length; n++) {
        var sel = n === sel0, yy = 80 + n * 18, label = items[n].t;
        var w = F.measure(label, 1) + 20;
        if (sel) {
          var pulse = 0.72 + Math.sin(this.t * 0.12) * 0.14;
          b.fillStyle = 'rgba(255,177,74,' + (pulse * 0.22).toFixed(3) + ')';
          b.fillRect(Math.round(VW / 2 - w / 2), yy - 3, w, 12);
          F.icon(b, 'right', VW / 2 - w / 2 - 10, yy + 1, PAL.warm, 1);
        }
        var br = label.indexOf('[');
        if (br > 0) {
          // name on the left, switch state on the right, so the list still reads
          F.text(b, label.slice(0, br).replace(/\s+$/, ''), VW / 2 - 2, yy, sel ? PAL.paper : PAL.dim, 1, { align: 'right' });
          F.text(b, label.slice(br), VW / 2 + 2, yy, /ON \]/.test(label) ? PAL.lilac : (sel ? PAL.paper : 'rgba(154,134,168,0.75)'), 1, { align: 'left' });
        } else F.text(b, label, VW / 2, yy, sel ? PAL.warm : PAL.dim, 1, { align: 'center' });
      }
    }
    var p = this.player;
    F.text(b, 'MOTES ' + this.W.motes + '/' + this.W.motesTotal + '    TIME ' + fmtTime(this.levelTime) + '    DEATHS ' + this.levelDeaths,
      VW / 2, 236, PAL.paper, 1, { align: 'center' });
    F.text(b, (PL.input.source() === 'pad' ? 'INPUT: GAMEPAD' : 'INPUT: KEYBOARD') +
      (PL.audio.musicOn() ? '' : '    MUTED'), VW / 2, 250, PAL.cool, 1, { align: 'center' });
    F.text(b, 'UP/DOWN PICK    A OR X CHANGES    B GOES BACK', VW / 2, 272, PAL.dim, 1, { align: 'center' });
    this.blit();
  };

  Game.prototype.drawClear = function () {
    var b = this.bctx, s = this.stats;
    this.paper(b, 0.88);
    var P = A.props();
    b.save(); b.globalAlpha = 0.7;
    b.drawImage(A.glow('rgba(255,210,87,0.6)', 46).c, VW / 2 - 46, 40 - 46);
    b.restore();
    b.drawImage(P.shard[Math.floor(this.t * 0.13) % P.shard.length].c, VW / 2 - 11, 24, 44, 44);
    F.text(b, 'SUN SHARD RECOVERED', VW / 2, 78, PAL.warm, 2, { align: 'center', shadow: PAL.ink, shadowDy: 2 });
    F.text(b, s.name, VW / 2, 104, PAL.paper, 1, { align: 'center' });
    var rows = [
      ['MOTES', s.motes + ' / ' + s.total],
      ['TIME', fmtTime(s.time)],
      ['DEATHS', String(s.deaths)],
      ['SCORE', pad6(this.score)]
    ];
    for (var i = 0; i < rows.length; i++) {
      var y = 128 + i * 16;
      F.text(b, rows[i][0], VW / 2 - 20, y, PAL.dim, 1, { align: 'right' });
      F.text(b, rows[i][1], VW / 2 + 20, y, PAL.paper, 1);
    }
    if (this.newBest) F.text(b, 'NEW BEST', VW / 2, 196, PAL.warm, 2, { align: 'center' });
    if (this.stateT > 40) {
      b.globalAlpha = 0.6 + Math.sin(this.t * 0.1) * 0.3;
      F.text(b, 'A TO KEEP GOING', VW / 2, 232, PAL.paper, 1, { align: 'center' });
      b.globalAlpha = 1;
    }
    this.blit();
  };

  Game.prototype.drawEmber = function () {
    var b = this.bctx, e = EMBERS[clamp(this.levelIndex, 0, 3)];
    b.setTransform(1, 0, 0, 1, 0, 0);
    b.fillStyle = '#0b0812'; b.fillRect(0, 0, VW, VH);
    var r = 60 + Math.sin(this.t * 0.03) * 6;
    b.save(); b.globalAlpha = 0.55;
    b.drawImage(A.glow(hexA(e.col, 0.6), r + 30).c, VW / 2 - r - 30, 104 - r - 30);
    b.restore();
    // the ember itself
    b.save();
    b.translate(VW / 2, 104);
    b.rotate(Math.sin(this.t * 0.02) * 0.12);
    A.ell(b, 0, 0, 16, 16, '#3a2418');
    A.ell(b, 0, 0, 12, 12, e.col);
    A.ell(b, -3, -3, 4, 4, '#fff6c8');
    b.restore();
    for (var i = 0; i < 8; i++) {
      var a = this.t * 0.02 + i / 8 * TAU;
      A.px(b, VW / 2 + Math.cos(a) * 34 - 1, 104 + Math.sin(a) * 34 - 1, 2, 2, e.col);
    }
    F.text(b, 'THE ' + e.name, VW / 2, 150, e.col, 2, { align: 'center', shadow: PAL.ink, shadowDy: 2 });
    F.text(b, 'ABILITY  ' + e.ability, VW / 2, 178, PAL.paper, 1, { align: 'center' });
    F.text(b, e.key, VW / 2, 192, PAL.amber, 1, { align: 'center' });
    F.text(b, e.line, VW / 2, 216, PAL.dim, 1, { align: 'center' });
    if (this.stateT > 40) {
      b.globalAlpha = 0.6 + Math.sin(this.t * 0.1) * 0.3;
      F.text(b, 'A TO WALK ON', VW / 2, 248, PAL.paper, 1, { align: 'center' });
      b.globalAlpha = 1;
    }
    this.blit();
  };

  Game.prototype.drawOver = function () {
    var b = this.bctx;
    this.paper(b, 0.86);
    F.text(b, 'THE SPARK WENT OUT', VW / 2, 60, PAL.rose, 2, { align: 'center', shadow: PAL.ink, shadowDy: 2 });
    F.text(b, 'LEVEL ' + (this.levelIndex + 1) + ' - ' + this.W.L.meta.name, VW / 2, 88, PAL.dim, 1, { align: 'center' });
    F.text(b, 'MOTES ' + this.W.motes + '/' + this.W.motesTotal + '   SCORE ' + pad6(this.score), VW / 2, 108, PAL.paper, 1, { align: 'center' });
    if (!this.menu || this.menu.items[0] === 'TRY AGAIN') this.menu = { i: 0, items: this.overItems() };
    var m = this.menu;
    this.menuDraw(b, m.items, m.i, VW / 2, m.items.length > 2 ? 140 : 152, 22, 2);
    F.text(b, this.checkpoint ? 'THE LAST LANTERN IS STILL LIT - CONTINUING COSTS A QUARTER OF THE SCORE' : 'NO LANTERN LIT HERE YET - THE START IS ALL THERE IS', VW / 2, 226, 'rgba(154,134,168,0.7)', 1, { align: 'center' });
    F.text(b, 'ASSIST SWITCHES ARE IN THE PAUSE MENU', VW / 2, 244, PAL.lilac, 1, { align: 'center' });
    this.blit();
  };

  Game.prototype.drawBossDown = function () {
    var b = this.bctx, t = this.stateT;
    var a = clamp(t / 30, 0, 1) * 0.6;
    b.save();
    b.fillStyle = 'rgba(11,8,18,' + a.toFixed(3) + ')';
    b.fillRect(0, 0, VW, VH);
    F.text(b, 'VOLTRAX FALLS', VW / 2, VH / 2 - 26, PAL.lilac, 3, { align: 'center', shadow: PAL.ink, shadowDy: 2 });
    F.text(b, 'THE LAST EMBER LOOSENS FROM ITS WINGS', VW / 2, VH / 2 + 6, PAL.paper, 1, { align: 'center' });
    if (t > 90) {
      b.globalAlpha = clamp((t - 90) / 40, 0, 1);
      F.text(b, '+5000', VW / 2, VH / 2 + 28, PAL.warm, 2, { align: 'center' });
      b.globalAlpha = 1;
    }
    b.restore();
    this.blit();
  };

  Game.prototype.drawEnding = function () {
    var b = this.bctx, t = this.endingT;
    b.setTransform(1, 0, 0, 1, 0, 0);
    // a dark burrow that fills with light
    var k = clamp(t / 620, 0, 1);
    var g = b.createLinearGradient(0, 0, 0, VH);
    g.addColorStop(0, V.rgb(V.mix([10, 8, 16], [58, 30, 24], k)));
    g.addColorStop(1, V.rgb(V.mix([6, 5, 10], [26, 16, 12], k)));
    b.fillStyle = g; b.fillRect(0, 0, VW, VH);

    var lit = clamp((t - 120) / 260, 0, 1);
    b.fillStyle = '#1a1420';
    b.fillRect(VW / 2 - 54, 150, 108, 108);
    b.fillStyle = V.rgb(V.mix([16, 12, 22], [255, 160, 60], lit));
    b.fillRect(VW / 2 - 40, 168, 80, 90);
    b.save();
    if (lit > 0.02) { b.globalAlpha = lit * (0.55 + Math.sin(t * 0.05) * 0.12); b.drawImage(A.glow('rgba(255,150,50,0.75)', 110).c, VW / 2 - 110, 210 - 110); }
    b.restore();

    // four ember sockets lighting in turn
    for (var i = 0; i < 4; i++) {
      var on = clamp((t - 40 - i * 90) / 60, 0, 1);
      var ex = VW / 2 - 66 + i * 44, ey = 128;
      b.fillStyle = '#241a24'; A.ring(b, ex, ey, 8, 8, '#3a2a34');
      if (on > 0.02) {
        b.save(); b.globalAlpha = on;
        b.drawImage(A.glow(hexA(EMBERS[i].col, 0.8), 20).c, ex - 20, ey - 20);
        A.ell(b, ex, ey, 4 + on * 2, 4 + on * 2, EMBERS[i].col);
        b.restore();
      }
    }
    // lanterns down the sides
    var P = A.props();
    for (i = 0; i < 8; i++) {
      var lx = 26 + (i % 4) * 26, side = i < 4 ? 0 : 1;
      if (side) lx = VW - 26 - (i % 4) * 26;
      var ly = 150 + Math.floor(i / 4) * 60;
      var on2 = clamp((t - 320 - i * 40) / 50, 0, 1);
      if (on2 > 0.02) { b.save(); b.globalAlpha = on2 * 0.7; b.drawImage(A.glow('rgba(255,190,90,0.7)', 18).c, lx - 18, ly - 18); b.restore(); }
      b.drawImage(P.lantern[on2 > 0.5 ? 1 : 0].c, lx - 9, ly - 8);
    }

    // Pip, small, walking in and then sitting
    var PF = A.playerFrames();
    var fr2 = t < 300 ? PF.run[Math.floor(t * 0.22) % 8] : PF.celebrate[Math.floor(t * 0.1) % 4];
    var px3 = t < 300 ? lerp(-20, VW / 2 - 8, clamp(t / 300, 0, 1)) : VW / 2 - 8;
    b.save(); b.globalAlpha = 0.5;
    b.drawImage(A.glow('rgba(255,140,40,0.5)', 26).c, px3 - 18, 244 - 26);
    b.restore();
    b.drawImage(fr2.c, Math.round(px3) - 13, 252 - fr2.h + 3);

    // particles
    this.parts.draw(b, 0, 0, false);

    // prose, printed as a column once the forge catches
    if (t > 380) {
      b.save(); b.globalAlpha = clamp((t - 380) / 80, 0, 1);
      var start = clamp(Math.floor((t - 380) / 150), 1, ENDING.length);
      var yy = 22;
      for (i = 0; i < start && i < ENDING.length; i++) {
        if (!ENDING[i]) { yy += 4; continue; }
        F.text(b, ENDING[i], 16, yy, i === 0 ? PAL.warm : PAL.paper, 1);
        yy += 12;
      }
      b.restore();
    }
    if (t > 1200) {
      b.globalAlpha = 0.6 + Math.sin(this.t * 0.08) * 0.3;
      F.text(b, 'A', VW / 2, VH - 20, PAL.paper, 1, { align: 'center' });
      b.globalAlpha = 1;
    }
    this.blit();
  };

  Game.prototype.drawCredits = function () {
    var b = this.bctx;
    b.setTransform(1, 0, 0, 1, 0, 0);
    b.fillStyle = '#0b0812'; b.fillRect(0, 0, VW, VH);
    this.parts.draw(b, 0, 0, false);
    F.text(b, 'THE SUNFORGE IS LIT', VW / 2, 34, PAL.warm, 3, { align: 'center', shadow: PAL.ink, shadowDy: 2 });
    F.text(b, 'FOUR FOR FOUR. NOTHING COLD LEFT WITH A NAME.', VW / 2, 66, PAL.paper, 1, { align: 'center' });
    var rows = [
      ['FINAL SCORE', pad6(this.score)],
      ['BEST', pad6(this.best)],
      ['DEATHS ON THE WALK', String(this.runDeaths)],
      ['TIME ON THE WALK', fmtTime(this.runTime || this.levelTime)]
    ];
    for (var i = 0; i < rows.length; i++) {
      F.text(b, rows[i][0], VW / 2 - 16, 96 + i * 15, PAL.dim, 1, { align: 'right' });
      F.text(b, rows[i][1], VW / 2 + 16, 96 + i * 15, PAL.paper, 1);
    }
    var y = 168;
    ['MADE FOR THE ARCADE BENCH', '', 'A GAME CALLED EMBERLING', 'FOUR LEVELS, ONE FOX, NO INTERNET.', '',
      'CODE, ART, SOUND AND TYPE: ALL GENERATED IN THIS FOLDER.'].forEach(function (l, n) {
      F.text(b, l, VW / 2, y + n * 12, n === 0 ? PAL.amber : PAL.dim, 1, { align: 'center' });
    });
    F.text(b, 'THANK YOU FOR WALKING WITH PIP', VW / 2, 244, PAL.paper, 1, { align: 'center' });
    b.globalAlpha = 0.6 + Math.sin(this.t * 0.1) * 0.3;
    F.text(b, 'A / B  BACK TO THE TITLE', VW / 2, 262, PAL.paper, 1, { align: 'center' });
    b.globalAlpha = 1;
    this.blit();
  };

  /* ---------------- helpers ---------------- */
  function fmtTime(frames) {
    var s = Math.floor(frames / 60);
    var m = Math.floor(s / 60); s -= m * 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }
  function pad6(n) { n = String(Math.max(0, n | 0)); while (n.length < 6) n = '0' + n; return n; }
  function hexA(hex, a) {
    var h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }
  function shortPad(id) {
    id = String(id || '');
    if (/8bitdo|ultimate/i.test(id)) return '8BITDO ULTIMATE 2';
    var m = id.match(/^0?[0-9a-f]{4}-0?[0-9a-f]{4}-(.+)$/i);
    return (m ? m[1] : id).slice(0, 26).toUpperCase();
  }

  Game.prototype.hexA = hexA;
  Game.prototype.fmtTime = fmtTime;
  PL.Game = Game;
  PL.PAL = PAL;
  PL.EMBERS = EMBERS;
})(window.EMBERLING = window.EMBERLING || {});
