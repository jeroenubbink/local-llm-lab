/* validate.js — node-only sanity checks for js/levels.js (dev tool, not shipped gameplay).
 * Conventions: spawn/checkpoint/goal y = the SURFACE row (first solid/oneway row
 * the player stands on). hearts y = floating tile, ground within 3 below. */
"use strict";
const Levels = require("./js/levels.js");

let bad = 0;
const fail = (msg) => { bad++; console.log("  FAIL " + msg); };

Levels.all.forEach((fn, li) => {
  const lv = fn();
  const g = lv.grid;
  const H = g.length, W = g[0].length;
  console.log(`level ${li + 1}: ${lv.name}  ${W}x${H}`);
  g.forEach((r, y) => { if (r.length !== W) fail(`row ${y} length ${r.length} != ${W}`); });
  const at = (x, y) => (x < 0 || y < 0 || y >= H || x >= W) ? "." : g[y][x];
  const surf = (x, y) => at(x, y) === "#" || at(x, y) === "=";
  // standing on top of row y needs the surface and 2 tiles of headroom
  const standOnTop = (x, y) => surf(x, y) && !surf(x, y - 1) && !surf(x, y - 2);

  const checkStand = (label, x, y) => {
    if (!standOnTop(x, y)) fail(`${label} at (${x},${y}) not standable (surf=${surf(x, y)} head=${surf(x, y - 1)}/${surf(x, y - 2)})`);
  };

  checkStand("spawn", lv.spawn.x, lv.spawn.y);
  lv.checkpoints.forEach((c, i) => checkStand(`checkpoint ${i}`, c.x, c.y));
  if (lv.goal) checkStand("goal", lv.goal.x, lv.goal.y);
  (lv.hearts || []).forEach((h, i) => {
    let ok = false;
    for (let d = 1; d <= 3; d++) if (standOnTop(h.x, h.y + d)) ok = true;
    if (!ok) fail(`heart ${i} at (${h.x},${h.y}) has no standable ground within 3 below`);
  });
  lv.sparks.forEach((s, i) => { if (at(s.x, s.y) === "#") fail(`spark ${i} at (${s.x},${s.y}) inside solid`); });
  lv.enemies.forEach((e, i) => {
    if (at(e.x, e.y) === "#" || at(e.x, e.y - 1) === "#") fail(`enemy ${i} ${e.type} at (${e.x},${e.y}) inside solid`);
    if (e.type === "walker" || e.type === "hopper") {
      let ok = false;
      for (let d = 1; d <= 4; d++) if (surf(e.x, e.y + d)) ok = true;
      if (!ok) fail(`enemy ${i} ${e.type} at (${e.x},${e.y}) has no ground within 4 below`);
    }
  });
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
    if (at(x, y) === "^" && !surf(x, y + 1)) fail(`spike at (${x},${y}) floats`);

  if (!lv.vertical) {
    const top = [];
    for (let x = 0; x < W; x++) {
      let t = -1;
      for (let y = 0; y < H; y++) if (at(x, y) === "#") { t = y; break; }
      top.push(t);
    }
    let run = 0; const issues = [];
    for (let x = 1; x < W; x++) {
      const a = top[x - 1], b = top[x];
      if (a === -1 || b === -1) { run++; if (run >= 5) issues.push(`gap>=5 at x~${x}`); continue; }
      run = 0;
      const d = a - b;
      if (d >= 4) issues.push(`step up ${d} at x=${x}`);
      if (d <= -7) issues.push(`drop ${-d} at x=${x}`);
    }
    if (issues.length) console.log("  terrain: " + issues.join(", "));
  }
  console.log(`  checkpoints=${lv.checkpoints.length} sparks=${lv.sparks.length} enemies=${lv.enemies.length}` +
    (lv.hearts ? ` hearts=${lv.hearts.length}` : "") + (lv.killY ? ` killY=${lv.killY}` : ""));
});

console.log(bad ? `\n${bad} problems` : "\nall checks passed");
process.exit(bad ? 1 : 0);