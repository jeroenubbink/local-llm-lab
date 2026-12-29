#!/usr/bin/env node
/* Offline replay bots: deterministic routing with expert and clumsy profiles. */
"use strict";
const fs = require("fs");
const path = require("path");
const { Run, distanceBetween } = require("./core.js");

const DT = 1 / 120;

function nearestSparkDirection(run, cell = null) {
  const start = cell || { c: run.player.c, r: run.player.r };
  const queue = [{ c: start.c, r: start.r, first: null }];
  const seen = new Set([`${start.c},${start.r}`]);
  for (let head = 0; head < queue.length; head += 1) {
    const current = queue[head];
    for (const next of run.neighbors(current.c, current.r)) {
      const key = `${next.c},${next.r}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const first = current.first || next.dir;
      if (run.grid[next.r][next.c] === 1) return first;
      queue.push({ c: next.c, r: next.r, first });
    }
  }
  return null;
}

function activeThreats(run) {
  const pp = run.position(run.player);
  return run.enemies
    .filter((enemy) => enemy.state === "active")
    .map((enemy) => ({ enemy, position: run.position(enemy), distance: distanceBetween(run.position(enemy), pp, run.cols) }))
    .filter((threat) => threat.distance < 4)
    .sort((a, b) => a.distance - b.distance);
}

function escapeDirection(run, threats, cell = null) {
  const p = cell || run.player;
  const options = run.neighbors(p.c, p.r);
  if (!options.length) return null;
  let best = null;
  let bestScore = -Infinity;
  for (const option of options) {
    const cell = { x: option.c, y: option.r };
    let nearest = Infinity;
    for (const threat of threats) nearest = Math.min(nearest, distanceBetween(cell, threat.position, run.cols));
    const spark = run.grid[option.r][option.c] === 1 ? 0.08 : 0;
    const score = nearest + spark;
    if (score > bestScore) { bestScore = score; best = option.dir; }
  }
  return best;
}

function play(levelIndex, seed, maxTime = 180, style = "expert") {
  const run = new Run(levelIndex, { seed, lives: 3 });
  let elapsed = 0;
  let deaths = 0;
  let cachedDirection = null;
  let reactionClock = 0;
  let planCell = "";
  let steps = 0;
  let rngState = (seed ^ 0xBEE6) >>> 0;
  const random = () => {
    rngState = (1664525 * rngState + 1013904223) >>> 0;
    return rngState / 4294967296;
  };
  while (elapsed < maxTime && steps < maxTime * 120 + 10) {
    let direction = null;
    if (run.state === "run") {
      const threats = activeThreats(run).filter((threat) => style !== "beginner" || threat.distance < 6);
      const moving = run.player.progress > 0.000001 && (run.player.toX !== run.player.fromX || run.player.toY !== run.player.fromY);
      const ahead = moving ? {
        c: ((run.player.toX % run.cols) + run.cols) % run.cols,
        r: run.player.toY
      } : { c: run.player.c, r: run.player.r };
      const aheadKey = `${ahead.c},${ahead.r}`;
      if (style === "beginner") {
        direction = cachedDirection;
        reactionClock -= DT;
        if (run.dashCharge >= 100 && threats.length && random() < 0.035) run.useDash();
        if (reactionClock <= 0) {
          const options = run.neighbors(ahead.c, ahead.r);
          if (threats.length) cachedDirection = escapeDirection(run, threats, ahead);
          else if (options.length && random() < 0.045) cachedDirection = options[Math.floor(random() * options.length)].dir;
          else cachedDirection = nearestSparkDirection(run, ahead);
          direction = cachedDirection;
          planCell = aheadKey;
          reactionClock = 0.14 + random() * 0.22;
        }
        if (random() < 0.003) direction = null;
      } else {
        if (aheadKey !== planCell || !cachedDirection) {
          cachedDirection = threats.length ? escapeDirection(run, threats, ahead) : nearestSparkDirection(run, ahead);
          planCell = aheadKey;
        }
        direction = cachedDirection;
      }
    }
    run.update(DT, direction ? direction.name : null);
    elapsed += DT;
    steps += 1;
    for (const event of run.drainEvents()) if (event.type === "hit") deaths += 1;
    if (run.state === "gameover" || run.state === "levelClear" || run.state === "victory") break;
  }
  return {
    level: levelIndex + 1,
    name: run.level.name,
    seed,
    survival: Number(elapsed.toFixed(3)),
    runTime: Number(run.runTime.toFixed(3)),
    cleared: run.state === "levelClear" || run.state === "victory",
    ended: run.state,
    score: run.score,
    lives: run.lives,
    deaths,
    dotsLeft: run.dotsLeft,
    style
  };
}

function average(values) { return values.reduce((sum, value) => sum + value, 0) / values.length; }
function median(values) {
  const sorted = values.slice().sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function main() {
  const args = process.argv.slice(2);
  const option = (name, fallback) => {
    const index = args.indexOf(name);
    return index >= 0 ? args[index + 1] : fallback;
  };
  const runs = Math.max(1, Number(option("--runs", "12")));
  const maxTime = Math.max(10, Number(option("--max-time", "180")));
  const output = option("--output", null);
  const style = option("--style", "expert");
  const results = [];
  for (let level = 0; level < 4; level += 1) {
    for (let i = 0; i < runs; i += 1) results.push(play(level, 1000 + level * 100 + i * 17, maxTime, style));
  }
  const summary = [];
  for (let level = 0; level < 4; level += 1) {
    const group = results.filter((result) => result.level === level + 1);
    const survivals = group.map((result) => result.survival);
    summary.push({
      level: level + 1,
      name: group[0].name,
      runs: group.length,
      averageSurvival: Number(average(survivals).toFixed(3)),
      medianSurvival: Number(median(survivals).toFixed(3)),
      clears: group.filter((result) => result.cleared).length,
      clearRate: Number((group.filter((result) => result.cleared).length / group.length).toFixed(3)),
      averageScore: Math.round(average(group.map((result) => result.score))),
      averageDeaths: Number(average(group.map((result) => result.deaths)).toFixed(2)),
      endings: group.reduce((acc, result) => { acc[result.ended] = (acc[result.ended] || 0) + 1; return acc; }, {})
    });
  }
  const report = {
    rules: style === "beginner"
      ? "Clumsy beginner: 0.14-0.36s reactions, 4.5% wrong turns while safe, close-hunter escapes, hesitations, occasional dash; 3 lives; deterministic seeds"
      : "BFS nearest spark; escape active hunters within 4 tiles; 3 lives; deterministic seeds",
    style, runs, maxTime, summary, results
  };
  const json = JSON.stringify(report, null, 2) + "\n";
  if (output) fs.writeFileSync(path.resolve(output), json);
  process.stdout.write(json);
}

if (require.main === module) main();
module.exports = { play, nearestSparkDirection, escapeDirection, activeThreats };
