/* OVERCLOCK — shared helpers. Everything hangs off the global OC namespace. */
(function (OC) {
  'use strict';

  OC.T = 50;                 // tile size in logical px (28x21 maze = 1400x1050)
  OC.COLS = 28;              // grid width
  OC.ROWS = 21;              // grid height (round-2 mazes)
  OC.MAZE_X = 260;           // maze origin — centered, side margins hold the HUD
  OC.MAZE_Y = 15;
  OC.VW = 1920;              // logical canvas size (16:9 design resolution)
  OC.VH = 1080;

  OC.clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
  OC.wrapCol = function (c) { return ((c % OC.COLS) + OC.COLS) % OC.COLS; };
  OC.lerp = function (a, b, t) { return a + (b - a) * t; };
  OC.easeOutCubic = function (t) { return 1 - Math.pow(1 - t, 3); };
  OC.easeInQuad = function (t) { return t * t; };
  OC.easeOutBack = function (t) { var c = 1.70158; var p = t - 1; return 1 + (c + 1) * p * p * p + c * p * p; };
  OC.tau = Math.PI * 2;

  // deterministic-ish rng helpers
  OC.rand = function (a, b) { return a + Math.random() * (b - a); };
  OC.randInt = function (a, b) { return Math.floor(a + Math.random() * (b - a + 1)); };

  // deterministic RNG for the (static) maze art so every reload looks the same
  OC.mulberry32 = function (seed) {
    var a = seed >>> 0 || 1;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  OC.random = OC.random || function () { return Math.random(); };
  OC.pick = function (arr) { return arr[Math.floor(OC.random() * arr.length)]; };

  // tile <-> pixel helpers (pixels = center of tile)
  OC.tileCenterX = function (col) { return OC.MAZE_X + col * OC.T + OC.T / 2; };
  OC.tileCenterY = function (row) { return OC.MAZE_Y + row * OC.T + OC.T / 2; };
  OC.pixelToCol = function (x) { return Math.floor((x - OC.MAZE_X) / OC.T); };
  OC.pixelToRow = function (y) { return Math.floor((y - OC.MAZE_Y) / OC.T); };

  OC.dirVec = {
    up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0], none: [0, 0]
  };
  OC.opposite = { up: 'down', down: 'up', left: 'right', right: 'left', none: 'none' };

  // localStorage with a safe fallback (file:// can deny it)
  var store = {
    get: function (k) {
      try { return window.localStorage.getItem(k); } catch (e) { return store.mem[k] || null; }
    },
    set: function (k, v) {
      try { window.localStorage.setItem(k, v); } catch (e) { store.mem[k] = v; }
    },
    mem: {}
  };
  OC.store = store;

  OC.hiScore = function () { return parseInt(store.get('oc_hiscore') || '0', 10) || 0; };
  OC.saveHiScore = function (s) {
    if (s > OC.hiScore()) store.set('oc_hiscore', String(s));
  };
  OC.soundOn = function () { return store.get('oc_sound') !== '0'; };
  OC.setSound = function (on) { store.set('oc_sound', on ? '1' : '0'); };
  OC.musicVol = function () {
    var v = parseFloat(store.get('oc_musvol'));
    return isNaN(v) ? 0.8 : OC.clamp(v, 0, 1);
  };
  OC.setMusicVol = function (v) { store.set('oc_musvol', String(OC.clamp(v, 0, 1))); };
  OC.sfxVol = function () {
    var v = parseFloat(store.get('oc_sfxvol'));
    return isNaN(v) ? 0.8 : OC.clamp(v, 0, 1);
  };
  OC.setSfxVol = function (v) { store.set('oc_sfxvol', String(OC.clamp(v, 0, 1))); };

  // little color utility
  OC.rgba = function (r, g, b, a) { return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')'; };

  OC.shake = { x: 0, y: 0, mag: 0, t: 0,
    kick: function (mag, dur) { this.mag = Math.max(this.mag, mag); this.t = Math.max(this.t, dur); },
    update: function (dt) {
      if (this.t > 0) {
        this.t -= dt;
        var m = this.mag * Math.max(0, this.t / 0.35);
        this.x = OC.rand(-m, m); this.y = OC.rand(-m, m);
        if (this.t <= 0) { this.mag = 0; this.x = 0; this.y = 0; }
      } else { this.x = 0; this.y = 0; }
    }
  };
})(typeof window !== 'undefined' ? (window.OC = window.OC || {}) : (globalThis.OC = globalThis.OC || {}));
