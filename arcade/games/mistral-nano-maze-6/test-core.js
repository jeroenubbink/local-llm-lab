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
  Object.assign(p, { c, r, fromX: c, fromY: r, toX: c, toY: r,
    progress: 0, dir, stopped: false, turning: false });
}
function putEnemy(run, index, x, y) {
  const e = run.enemies[index];
  Object.assign(e, { state: "active", c: x, r: y, fromX: x, fromY: y,
    toX: x, toY: y, progress: 0, dir: DIRECTIONS.right, releaseTimer: 999 });
}
function directionBetween(a, b) {
  return Object.values(DIRECTIONS).find((dir) => dir.x === b.x - a.x && dir.y === b.y - a.y);
}
function findTurnFixture(run, requireLater = false) {
  for (const target of run.floorCells) {
    if (!run.isDecision(target.x, target.y)) continue;
    const options = run.neighbors(target.x, target.y);
    for (const approach of options) {
      const incoming = directionBetween({ x: approach.c, y: approach.r }, target);
      if (!incoming || !run.isOpen(target.x, target.y, incoming)) continue;
      const wanted = options.find((option) => option.dir.x !== incoming.x && option.dir.y !== incoming.y
        && !(option.dir.x === -incoming.x && option.dir.y === -incoming.y));
      if (!wanted) continue;
      let later = null;
      if (requireLater) {
        let cell = target;
        for (let step = 0; step < 8; step += 1) {
          const next = run.neighbors(cell.x, cell.y).find((option) => option.dir.x === incoming.x && option.dir.y === incoming.y);
          if (!next) break;
          cell = { x: next.c, y: next.r };
          if (run.isDecision(cell.x, cell.y) && run.neighbors(cell.x, cell.y).some((option) => option.dir.x === wanted.dir.x && option.dir.y === wanted.dir.y)) {
            later = cell; break;
          }
        }
        if (!later) continue;
      }
      return { target, approach, incoming, wanted, later };
    }
  }
  return null;
}

// Geometry, spawn metadata, tunnel counts, and full floor connectivity.
for (let level = 0; level < 4; level += 1) {
  const run = new Run(level);
  assert(run.totalDots > 0);
  assert.strictEqual(run.rows, 23);
  assert.strictEqual(run.cols, 31);
  run.level.homes.forEach((home) => { assert.strictEqual(run.grid[home.y][home.x], 0); });
  run.level.gates.forEach((gate) => { assert.notStrictEqual(run.grid[gate.y][gate.x], 0); });
  const tunnels = run.grid.filter((row) => row[0] !== 0 && row[run.cols - 1] !== 0).length;
  assert(tunnels >= 1 && tunnels <= 2, `level ${level + 1} tunnel count ${tunnels}`);
  assert.strictEqual(run.level.silhouette.length, 23, `level ${level + 1} silhouette height`);
  for (let r = 0; r < 23; r += 1) {
    assert.strictEqual(run.level.silhouette[r].length, 31, `level ${level + 1} silhouette width`);
    for (let c = 0; c < 31; c += 1) {
      if (run.grid[r][c] !== 0) assert.strictEqual(run.level.silhouette[r][c], "1", `floor inside silhouette ${level + 1}:${r}:${c}`);
    }
  }
  const visited = new Set();
  const queue = [{ x: run.playerSpawn.x, y: run.playerSpawn.y }];
  visited.add(`${run.playerSpawn.x},${run.playerSpawn.y}`);
  for (let head = 0; head < queue.length; head += 1) {
    const cell = queue[head];
    for (const next of run.neighbors(cell.x, cell.y)) {
      const key = `${next.c},${next.r}`;
      if (!visited.has(key)) { visited.add(key); queue.push({ x: next.c, y: next.r }); }
    }
  }
  assert.strictEqual(visited.size, run.floorCells.length, `level ${level + 1} has disconnected floor`);
}

// The fixed-step simulation is independent of the caller's frame rate.
const coarse = quiet(new Run(0, { seed: 42 }));
const fine = quiet(new Run(0, { seed: 42 }));
for (let i = 0; i < 600; i += 1) {
  coarse.update(1 / 60, "up");
  fine.update(1 / 120, "up");
  fine.update(1 / 120, "up");
}
const cp = coarse.snapshot().player, fp = fine.snapshot().player;
assert(Math.abs(cp.x - fp.x) < 0.0001, `frame-rate x drift: ${cp.x} vs ${fp.x}`);
assert(Math.abs(cp.y - fp.y) < 0.0001, `frame-rate y drift: ${cp.y} vs ${fp.y}`);
assert.strictEqual(coarse.score, fine.score);

// Horizontal edge cells wrap, including the logical cell after arrival.
const wrap = quiet(new Run(0));
const wrapRow = wrap.grid.findIndex((row) => row[0] !== 0 && row[wrap.cols - 1] !== 0);
assert(wrapRow >= 0);
putPlayer(wrap, 0, wrapRow, DIRECTIONS.left);
wrap.player.toX = -1;
for (let i = 0; i < 20; i += 1) wrap.update(1 / 120, "left");
assert.strictEqual(wrap.player.c, 30);
assert.strictEqual(wrap.player.fromX, 30);

// A reverse press in mid-corridor is buffered, then turns at the next centre.
const reverse = quiet(new Run(0));
let reverseSpot = null;
for (let r = 0; r < reverse.rows && !reverseSpot; r += 1) {
  for (let c = 0; c < reverse.cols - 1; c += 1) {
    if (reverse.grid[r][c] !== 0 && reverse.grid[r][c + 1] !== 0) {
      reverseSpot = { c, r }; break;
    }
  }
}
assert(reverseSpot);
putPlayer(reverse, reverseSpot.c, reverseSpot.r, DIRECTIONS.right);
reverse.player.toX = reverseSpot.c + 1; reverse.player.progress = 0.5;
reverse.tapDirection("left");
assert.strictEqual(reverse.player.dir.name, "right");
assert(Math.abs(reverse.position(reverse.player).x - (reverseSpot.c + 0.5)) < 0.0001);
let sawReverse = false;
for (let i = 0; i < 30; i += 1) {
  reverse.update(1 / 120, "left");
  if (reverse.player.dir?.name === "left") sawReverse = true;
}
assert(sawReverse, "buffered reverse was not taken at the centre");
assert(reverse.position(reverse.player).x < reverseSpot.c + 1);

// A perpendicular press is retained until an upcoming junction centre.
const late = quiet(new Run(0));
let lateSetup = null;
for (const target of late.floorCells) {
  if (!late.isDecision(target.x, target.y)) continue;
  const options = late.neighbors(target.x, target.y);
  for (const approach of options) {
    const incoming = { x: -approach.dir.x, y: -approach.dir.y };
    const wanted = options.find((option) => !late.isDecision(target.x, target.y) ||
      (option.dir.x !== incoming.x || option.dir.y !== incoming.y) &&
      !(option.dir.x === -incoming.x && option.dir.y === -incoming.y));
    if (!wanted) continue;
    lateSetup = { target, approach, incoming, wanted }; break;
  }
  if (lateSetup) break;
}
assert(lateSetup, "no buffered-turn fixture");
putPlayer(late, lateSetup.approach.c, lateSetup.approach.r, lateSetup.incoming);
late.player.toX = lateSetup.target.x; late.player.toY = lateSetup.target.y;
late.player.progress = 0.2;
late.tapDirection(lateSetup.wanted.dir.name);
for (let i = 0; i < 30; i += 1) late.update(1 / 120, lateSetup.wanted.dir.name);
assert.strictEqual(late.player.dir.name, lateSetup.wanted.dir.name);

// A tap just after a centre is retained until the next usable decision cell.
// It must not snap the player backwards or turn in a one-tile corridor.
const earlyFixture = findTurnFixture(quiet(new Run(0)));
assert(earlyFixture, "no early-turn fixture");
const early = quiet(new Run(0));
putPlayer(early, earlyFixture.approach.c, earlyFixture.approach.r, earlyFixture.incoming);
early.player.toX = earlyFixture.target.x; early.player.toY = earlyFixture.target.y;
early.player.progress = 0.18;
early.tapDirection(earlyFixture.wanted.dir.name);
let earlyTurned = false;
for (let i = 0; i < 120; i += 1) {
  // The previous direction remains held while a quick perpendicular tap is
  // released before the next fixed update, just as it can in the browser.
  early.update(1 / 120, earlyFixture.incoming.name);
  if (early.player.dir?.name === earlyFixture.wanted.dir.name) { earlyTurned = true; break; }
}
assert(earlyTurned, "early perpendicular input was not taken at the next junction");

const lateFixture = findTurnFixture(quiet(new Run(0)), true);
assert(lateFixture, "no slightly-late-turn fixture");
const slightlyLate = quiet(new Run(0));
putPlayer(slightlyLate, lateFixture.target.x, lateFixture.target.y, lateFixture.incoming);
slightlyLate.player.toX = lateFixture.target.x + lateFixture.incoming.x;
slightlyLate.player.toY = lateFixture.target.y + lateFixture.incoming.y;
slightlyLate.player.progress = 0.12;
slightlyLate.tapDirection(lateFixture.wanted.dir.name);
assert.strictEqual(slightlyLate.player.dir.name, lateFixture.incoming.name, "late input snapped the player backwards");
let lateTurned = false;
for (let i = 0; i < 240; i += 1) {
  slightlyLate.update(1 / 120, lateFixture.incoming.name);
  if (slightlyLate.player.dir?.name === lateFixture.wanted.dir.name) { lateTurned = true; break; }
}
assert(lateTurned, "slightly late perpendicular input was lost");

// With no input, a junction keeps the current heading and a blocked heading
// stops at the centre. Neither case invents a perpendicular turn.
const noInput = quiet(new Run(0));
putPlayer(noInput, earlyFixture.target.x, earlyFixture.target.y, earlyFixture.incoming);
noInput.player.toX = earlyFixture.target.x + earlyFixture.incoming.x;
noInput.player.toY = earlyFixture.target.y + earlyFixture.incoming.y;
noInput.update(1 / 120, null);
assert.strictEqual(noInput.player.dir.name, earlyFixture.incoming.name, "player turned itself at a junction");
assert.notStrictEqual(noInput.player.dir.name, earlyFixture.wanted.dir.name);
const blockedDirection = Object.values(DIRECTIONS).find((dir) => !noInput.isOpen(earlyFixture.target.x, earlyFixture.target.y, dir));
assert(blockedDirection);
putPlayer(noInput, earlyFixture.target.x, earlyFixture.target.y, blockedDirection);
noInput.update(1 / 120, null);
assert(noInput.player.stopped && noInput.player.dir === null, "player chose a direction by itself at a blocked centre");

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

// Dash charges, moves faster, and grants collision immunity while active.
const dash = quiet(new Run(0));
dash.dashCharge = 100;
assert.strictEqual(dash.useDash(), true);
assert.strictEqual(dash.dashCharge, 0);
assert(dash.dashTimer > 0);
putPlayer(dash, 10, 1);
putEnemy(dash, 0, 10.1, 1);
dash.checkCollisions();
assert.strictEqual(dash.state, "run");

// Power-ups use per-sector duration and clear transitions are reachable.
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

// Death mercy resets actors, grants grace, and accumulates per-maze slowdown.
const mercy = quiet(new Run(0));
const baseSpeed = mercy.enemies[0].baseSpeed;
mercy.hitPlayer();
assert.strictEqual(mercy.state, "hit");
assert.strictEqual(mercy.deathsThisMaze, 1);
for (let i = 0; i < 180; i += 1) mercy.update(1 / 120);
assert.strictEqual(mercy.state, "run");
assert(mercy.invulnerable > 0);
assert(mercy.speedFor(mercy.enemies[0]) < baseSpeed);
const over = quiet(new Run(0));
over.lives = 1;
over.hitPlayer();
for (let i = 0; i < 200; i += 1) over.update(1 / 120);
assert.strictEqual(over.state, "gameover");

// Seeded simulations remain reproducible.
const a = quiet(new Run(2, { seed: 9876 }));
const b = quiet(new Run(2, { seed: 9876 }));
for (let i = 0; i < 240; i += 1) { a.update(1 / 120, "down"); b.update(1 / 120, "down"); }
assert.deepStrictEqual(a.snapshot(), b.snapshot());

console.log("core assertions: OK");
