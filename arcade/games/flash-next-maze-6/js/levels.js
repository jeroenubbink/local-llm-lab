/* OVERCLOCK — levels.js : one entry per maze.  This is the single source of
   truth for pacing: the browser game and the headless bot (tools/bot.mjs) both
   read it, so the bot tests the difficulty people actually play.

   Round-2 rules baked in here:
     - the player is always 0.8-1.2 tiles/s faster than every daemon,
     - early mazes: long wandering phases, short chases, long power pellets,
     - later mazes: faster, angrier, sharper eyes, shorter power pellets,
       and a fifth daemon (the Warden) joins the crew from maze 4 on. */
(function (root) {
  'use strict';
  var OC = root.OC = root.OC || {};

  //                                1        2        3        4        5        6
  /* One row per maze - this table *is* the difficulty curve.

     playerSpeed / daemonSpeed  tiles per second (the player is always 0.8-1.2
                                tiles/s quicker, so you can outrun anyone)
     wander / hunt              seconds a daemon keeps its own routine before
                                hunting, and how long a hunt lasts
     release                    seconds before each daemon leaves its pen
     patrol                     how far from its pen a daemon loiters
     sight / memory             how well it finds you (BFS tiles / seconds)
     fright                     how long a power pellet keeps them scared     */
  var TABLE = [
    { playerSpeed: 6.40, daemonSpeed: 5.20, fright: 8.0, wander: [10, 15], hunt: [2.5, 4.5],
      release: [3, 12, 26, 44, 66], patrol: [3, 9], sight: 5.0, memory: 2.0,
      crew: ['sentinel', 'phantom', 'stalker', 'drifter'] },
    { playerSpeed: 6.55, daemonSpeed: 5.50, fright: 6.5, wander: [7, 11], hunt: [4, 7],
      release: [2.5, 9, 19, 32, 48], patrol: [4, 11], sight: 5.5, memory: 2.4,
      crew: ['sentinel', 'phantom', 'stalker', 'drifter'] },
    { playerSpeed: 6.70, daemonSpeed: 5.75, fright: 5.5, wander: [6, 9], hunt: [5.5, 8.5],
      release: [2, 8, 16, 27, 40], patrol: [5, 12], sight: 6.0, memory: 2.8,
      crew: ['sentinel', 'phantom', 'stalker', 'drifter'] },
    { playerSpeed: 6.85, daemonSpeed: 5.95, fright: 4.8, wander: [5.5, 8.5], hunt: [6.5, 9.5],
      release: [2, 7, 13, 22, 32], patrol: [5, 13], sight: 6.2, memory: 3.0,
      crew: ['sentinel', 'phantom', 'stalker', 'drifter', 'warden'] },
    { playerSpeed: 6.95, daemonSpeed: 6.05, fright: 4.5, wander: [5, 8.5], hunt: [7, 10],
      release: [2, 6, 13, 21, 31], patrol: [6, 14], sight: 5.8, memory: 3.0,
      crew: ['sentinel', 'phantom', 'stalker', 'warden', 'drifter'] },
    { playerSpeed: 7.00, daemonSpeed: 6.148, fright: 3.8, wander: [4, 7], hunt: [8, 11],
      release: [1.5, 5, 10, 17, 26], patrol: [6, 15], sight: 6.5, memory: 3.2,
      crew: ['sentinel', 'phantom', 'stalker', 'warden', 'drifter'] }
  ];

  // Per-maze visual + music identity.  The renderer paints the whole scene
  // (slab, corridors, margins, mood light) from this; the sequencer transposes
  // and re-voices the play track with key/bpm/lead.  `scene` picks the margin
  // decoration drawn around the maze.
  var THEMES = [
    { bg: ['#04081a', '#0c2038'], slabTop: '#16395f', slabBot: '#0b2440', slabEdge: '#2fd8ff',
      trim: '#35e0ff', floor: '#0d2438', floorHi: '#1a5a80', dot: '#ffd9a0', accent: '#35e0ff',
      mood: 'rgba(40,150,255,0.05)', scene: 'circuit', label: 'BOOT BAY',
      key: 0, bpm: 1.0, lead: 'triangle', wallL: 1.0, wallS: 1.0 },
    { bg: ['#180707', '#33100c'], slabTop: '#5f2016', slabBot: '#33100a', slabEdge: '#ff7a3a',
      trim: '#ffb27a', floor: '#2c130c', floorHi: '#a04a22', dot: '#ffe6a0', accent: '#ff8a4a',
      mood: 'rgba(255,110,40,0.06)', scene: 'vents', label: 'FURNACE',
      key: -3, bpm: 1.06, lead: 'square', wallL: 0.98, wallS: 1.12 },
    { bg: ['#030d0f', '#0a2a22'], slabTop: '#125040', slabBot: '#092b22', slabEdge: '#4dffb0',
      trim: '#7dffc8', floor: '#0a2b21', floorHi: '#228864', dot: '#e6ffd9', accent: '#4dffb0',
      mood: 'rgba(60,255,170,0.045)', scene: 'buslanes', label: 'DATA PLAINS',
      key: 5, bpm: 0.94, lead: 'sine', wallL: 0.8, wallS: 1.2 },
    { bg: ['#0d0618', '#261040'], slabTop: '#452070', slabBot: '#240f3d', slabEdge: '#c07aff',
      trim: '#d9a8ff', floor: '#1f0f34', floorHi: '#7436a8', dot: '#f0d9ff', accent: '#c07aff',
      mood: 'rgba(170,90,255,0.06)', scene: 'rings', label: 'LOOP CHAMBER',
      key: 2, bpm: 1.1, lead: 'sawtooth', wallL: 1.0, wallS: 1.14 },
    { bg: ['#060a18', '#0e1a44'], slabTop: '#1d3275', slabBot: '#0f1941', slabEdge: '#7aa8ff',
      trim: '#a8c8ff', floor: '#0e1838', floorHi: '#3860c0', dot: '#d9e6ff', accent: '#7aa8ff',
      mood: 'rgba(90,130,255,0.07)', scene: 'strata', label: 'DEEP STACK',
      key: -5, bpm: 1.14, lead: 'square', wallL: 0.9, wallS: 1.24 },
    { bg: ['#120b04', '#33200a'], slabTop: '#6b4b16', slabBot: '#3a2709', slabEdge: '#ffd45e',
      trim: '#ffe89a', floor: '#2b1e0a', floorHi: '#b0882a', dot: '#fff2cc', accent: '#ffd45e',
      mood: 'rgba(255,200,80,0.07)', scene: 'core', label: 'THE CORE',
      key: 7, bpm: 1.18, lead: 'sawtooth', wallL: 0.78, wallS: 1.22 }
  ];

  OC.THEMES = THEMES;

  OC.LEVELS = [];
  for (var i = 0; i < OC.MAZES.length; i++) {
    var t = TABLE[i];
    OC.LEVELS.push({
      index: i,
      name: OC.MAZES[i].name,
      tag: OC.MAZES[i].tag,
      playerSpeed: t.playerSpeed,
      daemonSpeed: t.daemonSpeed,
      fright: t.fright,
      sight: t.sight,
      memory: t.memory,
      patrol: t.patrol,
      wander: t.wander,
      hunt: t.hunt,
      release: t.release,
      crew: t.crew,
      theme: THEMES[i % THEMES.length],
      // daemons walk slower in wrap tunnels and pay for every corner they turn
      tunnelSlow: 0.62,
      cornerSlow: 0.66,
      cornerSlowTime: 0.18,
      frightSlow: 0.62,
      eyesSpeed: 8.5,
      // OVERCLOCK meter: hold SHIFT for a short burst of extra speed.  It
      // charges as you eat, so using it is a decision, not a free button.
      boostFactor: 1.45,
      boostDrain: 0.42,          // meter per second while boosting
      boostRefill: 0.13,         // meter per second while not boosting
      boostPerDot: 0.011,        // meter per pellet
      boostNeed: 0.22,           // minimum charge to start a burst
      boostCooldown: 1.2,
      // hitboxes are deliberately smaller than a tile
      playerRadius: 0.30,
      daemonRadius: 0.27,
      hitDistance: 0.50
    });
  }

  OC.SCORE = { dot: 10, power: 50, drop: 400, comboBase: 200, clearBonus: 500 };
  OC.START_LIVES = 3;
  OC.EXTRA_LIFE_EVERY = 15000;      // and one for clearing a maze without dying
  OC.LIVES_MAX = 5;
})(typeof window !== 'undefined' ? window : globalThis);
