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
    { playerSpeed: 6.55, daemonSpeed: 5.40, fright: 7.0, wander: [8, 12], hunt: [4, 6],
      release: [2.5, 10, 21, 36, 54], patrol: [4, 11], sight: 5.5, memory: 2.4,
      crew: ['sentinel', 'phantom', 'stalker', 'drifter'] },
    { playerSpeed: 6.70, daemonSpeed: 5.70, fright: 6.0, wander: [6.5, 9.5], hunt: [5, 8],
      release: [2, 8, 17, 28, 42], patrol: [5, 12], sight: 6.0, memory: 2.8,
      crew: ['sentinel', 'phantom', 'stalker', 'drifter'] },
    { playerSpeed: 6.85, daemonSpeed: 5.85, fright: 5.0, wander: [6, 9], hunt: [6, 9],
      release: [2, 7, 14, 23, 34], patrol: [5, 13], sight: 6.2, memory: 3.0,
      crew: ['sentinel', 'phantom', 'stalker', 'drifter', 'warden'] },
    { playerSpeed: 6.95, daemonSpeed: 5.95, fright: 4.5, wander: [5.5, 9], hunt: [7, 10],
      release: [2, 7, 15, 24, 36], patrol: [6, 14], sight: 5.8, memory: 3.0,
      crew: ['sentinel', 'phantom', 'stalker', 'warden', 'drifter'] },
    { playerSpeed: 7.00, daemonSpeed: 6.05, fright: 3.8, wander: [4.2, 7.5], hunt: [8, 11],
      release: [1.5, 5, 11, 18, 28], patrol: [6, 15], sight: 6.5, memory: 3.2,
      crew: ['sentinel', 'phantom', 'stalker', 'warden', 'drifter'] }
  ];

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
