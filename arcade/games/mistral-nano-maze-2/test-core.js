#!/usr/bin/env node
"use strict";
const assert = require("assert");
const { Run, DIRECTIONS } = require("./core.js");

function quiet(run) {
  run.state = "run";
  run.enemies.forEach((enemy) => {
    enemy.state = "home";
    enemy.releaseTimer = 999;
  });
  return run;
}
function putPlayer(run, c, r, dir = null) {
  const p = run.player;
  p.c = c; p.r = r; p.fromX = c; p.fromY = r; p.toX = c; p.toY = r;
  p.progress = 0; p.dir = dir; p.stopped = false; p.turning = false;
}
function putEnemy(run, index, x, y) {
  const e = run.enemies[index];
  e.state = "active"; e.c = x; e.r = y; e.fromX = x; e.fromY = y;
  e.toX = x; e.toY = y; e.progress = 0; e.dir = DIRECTIONS.right;
  e.releaseTimer = 999;
}

// Geometry and spawn metadata are valid in every generated level.
for (let level = 0; level < 4; level += 1) {
  const run = new Run(level);
  assert(run.totalDots > 0);
  run.level.homes.forEach((home) => { assert.strictEqual(run.grid[home.y][home.x], 0); });
  run.level.gates.forEach((gate) => { assert.notStrictEqual(run.grid[gate.y][gate.x], 0); });
}

// The fixed-step simulation is independent of the caller's frame rate.
const coarse = new Run(0, { seed: 42 });
const fine = new Run(0, { seed: 42 });
for (let i = 0; i < 600; i += 1) {
  coarse.update(1 / 60, "right");
  fine.update(1 / 120, "right");
  fine.update(1 / 120, "right");
}
const cp = coarse.snapshot().player, fp = fine.snapshot().player;
assert(Math.abs(cp.x - fp.x) < 0.0001, `frame-rate x drift: ${cp.x} vs ${fp.x}`);
assert(Math.abs(cp.y - fp.y) < 0.0001, `frame-rate y drift: ${cp.y} vs ${fp.y}`);
assert.strictEqual(coarse.score, fine.score);

// Horizontal edge cells wrap, including the logical cell after arrival.
const wrap = quiet(new Run(0));
putPlayer(wrap, 0, 1, DIRECTIONS.left);
wrap.player.toX = -1;
for (let i = 0; i < 20; i += 1) wrap.update(1 / 120, "left");
assert.strictEqual(wrap.player.c, 30);
assert(wrap.player.fromX === 30);

// Reversal is immediate and preserves the fractional position.
const reverse = quiet(new Run(0));
putPlayer(reverse, 5, 1, DIRECTIONS.right);
reverse.player.toX = 6; reverse.player.progress = 0.5;
reverse.tapDirection("left");
assert.strictEqual(reverse.player.dir.name, "left");
assert(Math.abs(reverse.position(reverse.player).x - 5.5) < 0.0001);
for (let i = 0; i < 30; i += 1) reverse.update(1 / 120, "left");
assert(reverse.player.c <= 5);

// A perpendicular press just after a junction centre is accepted.
const late = quiet(new Run(0));
putPlayer(late, 13, 15, DIRECTIONS.right);
late.player.toX = 14; late.player.progress = 0.2;
late.tapDirection("up");
late.update(1 / 120, "up");
assert.strictEqual(late.player.dir.name, "up");
assert(late.position(late.player).y < 15);

// Collision uses clear sub-tile overlap, not a whole-tile radius.
const collision = quiet(new Run(0));
putPlayer(collision, 10, 1);
putEnemy(collision, 0, 10.5, 1);
collision.checkCollisions();
assert.strictEqual(collision.state, "run");
putEnemy(collision, 0, 10.2, 1);
collision.checkCollisions();
assert.strictEqual(collision.state, "hit");
assert.strictEqual(collision.lives, 2);

// Power-ups use the per-sector duration and clear transitions are reachable.
for (let level = 0; level < 4; level += 1) {
  const run = quiet(new Run(level));
  run.grid[3][3] = 2;
  putPlayer(run, 3, 3);
  run.consumePlayerTile();
  assert.strictEqual(run.powerTimer, run.powerDuration);
}
const clear = quiet(new Run(0));
clear.dotsLeft = 1;
clear.grid[1][1] = 1;
putPlayer(clear, 1, 1);
clear.consumePlayerTile();
assert.strictEqual(clear.state, "clear");
for (let i = 0; i < 300; i += 1) clear.update(1 / 120);
assert.strictEqual(clear.state, "levelClear");
const over = quiet(new Run(0));
over.lives = 1;
over.hitPlayer();
for (let i = 0; i < 200; i += 1) over.update(1 / 120);
assert.strictEqual(over.state, "gameover");

console.log("core assertions: OK");
