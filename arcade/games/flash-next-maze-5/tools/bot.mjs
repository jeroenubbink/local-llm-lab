#!/usr/bin/env node
/* OVERCLOCK — tools/bot.mjs : play the mazes headless, no graphics.

   The bot uses the real simulation (js/maze.js + js/levels.js + js/entities.js)
   at the real difficulty, with deliberately simple rules:

     - eat the nearest dot,
     - run from daemons that are within 4 tiles,
     - when a power pellet is active, go and touch them instead.

   It exists to answer one question: is a maze beatable and fairly paced?  A
   run is "survived" for as long as the player is alive; a maze is cleared when
   every pellet is gone.

   usage: node tools/bot.mjs [mazeNumber] [runs] [--seed N] [--verbose]
          node tools/bot.mjs                  # all mazes, 30 runs on maze 1 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const STEP = 1 / 120;
const CAP = 300;            // seconds of game time per run

function loadEngine() {
  const sandbox = { console, Math, JSON, Object, Array, Date, performance: { now: () => Date.now() } };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  for (const f of ['js/utils.js', 'js/mazes.js', 'js/levels.js', 'js/maze.js', 'js/entities.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), sandbox, { filename: f });
  }
  return sandbox.OC;
}

function seededRandom(seed) {
  let s = seed >>> 0 || 1;
  return function () {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

/* Multi-source BFS: distance from every floor tile to the nearest tile in
   `sources` (-1 = unreachable).  Uses the player's passability. */
function fieldFrom(OC, maze, sources) {
  const COLS = OC.COLS, ROWS = OC.ROWS;
  const f = new Int32Array(COLS * ROWS).fill(-1);
  const q = [];
  for (const s of sources) {
    const i = s.r * COLS + s.c;
    if (f[i] === -1) { f[i] = 0; q.push(i); }
  }
  let head = 0;
  while (head < q.length) {
    const i = q[head++];
    const c = i % COLS, r = (i - i % COLS) / COLS;
    for (const n of maze.neighbors(c, r, 'player')) {
      const j = n.r * COLS + n.c;
      if (f[j] === -1) { f[j] = f[i] + 1; q.push(j); }
    }
  }
  return f;
}

function pelletList(OC, maze) {
  const out = [];
  for (let r = 0; r < OC.ROWS; r++) {
    for (let c = 0; c < OC.COLS; c++) {
      const v = maze.pelletAt(c, r);
      if (v === 1) out.push({ c, r, w: 0 });
      else if (v === 2) out.push({ c, r, w: 1 });
    }
  }
  return out;
}

function threatField(OC, maze, d) {
  return fieldFrom(OC, maze, [{ c: d.tc, r: d.tr }]);
}

/* One decision: which way to leave the tile we are standing on. */
/* Skill profiles.  `greedy` is a practiced player: fast reactions, uses the
   Overclock as an escape, hunts fleeing daemons.  `beginner` is deliberately
   clumsy — it thinks 6x slower, never touches the Overclock, underestimates
   wandering daemons and keeps eating dots even when the crew is fleeing. */
var SKILLS = {
  greedy:   { think: 0.05, radius: 9, safeCap: 6, safeW: 24, boost: true, hunt: true, wanderW: 0.72 },
  beginner: { think: 0.30, radius: 6, safeCap: 4, safeW: 15, boost: false, hunt: false, wanderW: 0.55 }
};
/* Roam one step: same fear rules, but the goal is simply to be where the
   daemons are not, and to keep moving.  Used for the survivability measure. */
function roamDir(OC, sim, maze, me, memo) {
  const COLS = OC.COLS;
  const here = { c: me.tc, r: me.tr };
  const opts = maze.neighbors(here.c, here.r, 'player');
  if (!opts.length) return 'none';
  const threats = [];
  for (const d of sim.daemons) {
    if (d.state !== 'out') continue;
    threats.push({ f: fieldFrom(OC, maze, [{ c: d.tc, r: d.tr }]), w: d.phase === 'hunt' ? 1 : 0.75 });
  }
  let best = me.dir, bestScore = -Infinity, bestSafe = 99;
  for (const o of opts) {
    const j = o.r * COLS + o.c;
    let safety = 99;
    for (const th of threats) safety = Math.min(safety, (th.f[j] < 0 ? 99 : th.f[j]) / th.w);
    const seen = memo.visits[j] || 0;
    let score = Math.min(safety, 7) * 30 - seen * 6 + (sim.time - (memo.lastAt[j] || -99)) * 0.6;
    if (o.dir === me.dir) score += 2;
    if (o.dir === OC.opposite[me.dir]) score -= 2;
    if (sim.frightT > 0 && safety < 3) score += 30;
    if (score > bestScore) { bestScore = score; best = o.dir; bestSafe = safety; }
  }
  // spend overclock only to shake a pursuer that is actually closing in
  const boost = bestSafe < 5 && sim.player.boostCool <= 0 && sim.player.boost >= 0.42;
  return { dir: best, boost };
}

function refill(maze) {
  const OC = maze.constructor === undefined ? null : null;
  for (let r = 0; r < maze.def.rows.length; r++) {
    for (let c = 0; c < maze.def.rows[r].length; c++) {
      if (maze.grid[r * maze.def.rows[0].length + c] !== 0) continue;
      const isPower = maze.pellet[r * maze.def.rows[0].length + c] === 2;
      maze.pellet[r * maze.def.rows[0].length + c] = isPower ? 2 : 1;
    }
  }
  maze.remaining = maze.totalPellets;
}

function chooseDir(OC, sim, maze, me, memo, skill) {
  const sk = SKILLS[skill] || SKILLS.greedy;
  const COLS = OC.COLS;
  const here = { c: me.tc, r: me.tr };
  const opts = maze.neighbors(here.c, here.r, 'player');
  if (!opts.length) return 'none';
  const fright = sim.frightT > 0;

  // where do we want to go?
  let goalField, goalLabel;
  if (fright && sk.hunt) {
    const prey = sim.daemons.filter(d => d.state === 'out');
    if (prey.length) {
      goalField = fieldFrom(OC, maze, prey.map(d => ({ c: d.tc, r: d.tr })));
      goalLabel = 'hunt';
    } else { goalField = memo.dots; goalLabel = 'dots'; }
  } else {
    if (!memo.dots || memo.dotStamp !== sim.maze.remaining) {
      const list = pelletList(OC, maze);
      // power pellets are worth a detour: bias them with a small discount
      memo.dots = fieldFrom(OC, maze, list.filter(p => p.w === 0));
      const pw = fieldFrom(OC, maze, list.filter(p => p.w === 1));
      for (let i = 0; i < memo.dots.length; i++) {
        if (memo.dots[i] >= 0 && pw[i] >= 0) memo.dots[i] = Math.min(memo.dots[i], pw[i] + 1);
        else if (memo.dots[i] === -1) memo.dots[i] = pw[i] >= 0 ? pw[i] + 1 : -1;
      }
      memo.dotStamp = sim.maze.remaining;
    }
    goalField = memo.dots;
    goalLabel = 'dots';
  }

  // how scared are we?  BFS distance from every daemon that is loose nearby.
  // Wanderers still kill, so they count too - just a little less frightening,
  // because they will turn away again soon.
  const threats = [];
  if (!fright) {
    for (const d of sim.daemons) {
      if (d.state !== 'out') continue;
      const raw = Math.abs(d.tc - here.c) + Math.abs(d.tr - here.r);
      if (raw <= sk.radius) threats.push({ f: threatField(OC, maze, d), weight: d.phase === 'hunt' ? 1 : sk.wanderW });
    }
  }

  const cur = goalField[here.r * COLS + here.c];
  let best = null, bestScore = -Infinity, bestSafe = 99;
  for (const o of opts) {
    const j = o.r * COLS + o.c;
    const g = goalField[j];
    if (g < 0) continue;
    let safety = 99;
    for (const th of threats) {
      const dd = th.f[j];
      safety = Math.min(safety, (dd < 0 ? 99 : dd) / th.weight);
    }
    // progress towards the goal matters, but staying alive matters more
    let score = 0;
    if (threats.length) {
      const gain = Math.min(safety, sk.safeCap) * sk.safeW;
      const progress = (cur < 0 ? 0 : cur) - (g < 0 ? 0 : g);
      score = gain + progress * (safety >= 3 ? 6 : 0.6) + (safety >= 5 ? 6 : 0);
    } else {
      score = -(g) * 10 + 100;
    }
    if (o.dir === me.dir) score += 2.5;               // keep the lane when equal
    if (o.dir === OC.opposite[me.dir]) score -= 1.5;  // reversing is a last resort
    if (fright && sk.hunt) score += 40;
    if (score > bestScore) { bestScore = score; best = o.dir; bestSafe = safety; }
  }
  const dir = best || me.dir;

  // Overclock is an escape, not a cruise control: spend it to break a chase,
  // or to catch a fleeing daemon before the fear runs out.  Otherwise save it.
  const cfg = sim.cfg, p = sim.player;
  let boost = false;
  if (sk.boost && p.boostCool <= 0 && p.boost >= 0.34) {
    if (!fright && bestSafe < 5.2) boost = true;
    if (fright && sim.frightT > 0.6 && cur >= 3 && cur <= 9) boost = true;
  }
  return { dir, boost };
}

function playRun(OC, levelIdx, seed, opts = {}) {
  OC.random = seededRandom(seed);
  const sim = new OC.Sim(levelIdx, { trail: false });
  const maze = sim.maze;
  const roam = opts.mode === 'survive';
  const memo = { dots: null, dotStamp: -1, visits: new Int32Array(OC.COLS * OC.ROWS), lastAt: new Float64Array(OC.COLS * OC.ROWS).fill(-99) };
  const skill = opts.skill || 'greedy';
  const think = (SKILLS[skill] || SKILLS.greedy).think;
  let lives = opts.lives === undefined ? 3 : opts.lives;
  let deaths = 0;
  let dir = sim.player.dir;
  let nextThink = 0;
  let pellets = maze.totalPellets - maze.remaining;
  let cleared = false, died = false;
  const log = [];

  // fairness probe: how often does the pack actually land on top of the player?
  let maxNear = 0, sumNear = 0, nearSamples = 0;
  const nearCount = () => {
    let n = 0;
    for (const d of sim.daemons) {
      if (d.state !== 'out') continue;
      if (OC.dist(sim.player.x, sim.player.y, d.x, d.y, true) <= 2) n++;
    }
    return n;
  };

  const steps = Math.round((opts.cap || CAP) / STEP);
  for (let s = 0; s < steps; s++) {
    // re-decide whenever we arrive in a new tile (plus a safety timer)
    let boost = false;
    if (sim.time >= nextThink) {
      const mv = roam ? roamDir(OC, sim, maze, sim.player, memo)
                      : chooseDir(OC, sim, maze, sim.player, memo, skill);
      dir = mv.dir; boost = mv.boost;
      nextThink = sim.time + think;
      const j = sim.player.tr * OC.COLS + sim.player.tc;
      if (roam) { memo.visits[j] = (memo.visits[j] || 0) + 1; memo.lastAt[j] = sim.time; }
    }
    if (roam && maze.remaining <= maze.totalPellets * 0.15) refill(maze);
    if (!roam && deaths && lives > 0 && sim.done && !cleared && !died) sim.respawn();
    sim.setIntent(dir, true, boost);
    sim.update(STEP);
    for (const e of sim.events) {
      if (e.e === 'death') {
        deaths++;
        lives--;
        if (lives <= 0) died = true;
      }
      if (e.e === 'clear') cleared = true;
    }
    pellets = maze.totalPellets - maze.remaining;
    if (s % 6 === 0 && !sim.done) { const nc = nearCount(); maxNear = Math.max(maxNear, nc); sumNear += nc; nearSamples++; }
    if (opts.trace && s % 24 === 0) {
      let near = 99, who = '-';
      for (const d of sim.daemons) {
        if (d.state !== 'out') continue;
        const dd = OC.dist(sim.player.x, sim.player.y, d.x, d.y, true);
        if (dd < near) { near = dd; who = d.type; }
      }
      log.push(`  t=${sim.time.toFixed(1)} p=${pellets}/${maze.totalPellets} near=${near.toFixed(1)}(${who}) ` +
        `fright=${sim.frightT.toFixed(1)} ` +
        sim.daemons.map(d => `${d.type.slice(0, 2)}${d.state[0]}${d.phase[0]}${d.want ? '>' + d.want[0] : ''}`).join(' '));
    }
    if (sim.done && (cleared || died)) break;
  }
  const t = sim.time;
  const crowd = nearSamples ? { worst: maxNear, avg: sumNear / nearSamples } : { worst: 0, avg: 0 };
  if (opts.trace) {
    console.log(log.slice(-26).join('\n'));
  }
  return {
    t, pellets, total: maze.totalPellets, cleared, died, deaths, crowd,
    cap: t >= (opts.cap || CAP) - 0.02
  };
}

function main() {
  const args = process.argv.slice(2);
  const verbose = args.includes('--verbose');
  const mode = args.includes('--survive') ? 'survive' : 'greedy';
  if (args.includes('--survive')) args.splice(args.indexOf('--survive'), 1);
  let skill = 'beginner';
  const skillIdx = args.indexOf('--skill');
  if (skillIdx >= 0) {
    skill = args[skillIdx + 1] === 'greedy' ? 'greedy' : 'beginner';
    args.splice(skillIdx, 2);
  }
  const trace = args.includes('--trace');
  const rest = args.slice();
  const seedIdx = rest.indexOf('--seed');
  let baseSeed = 20241227;
  if (seedIdx >= 0) {
    baseSeed = parseInt(rest[seedIdx + 1], 10) || baseSeed;
    rest.splice(seedIdx, 2);
  }
  for (const flag of ['--verbose', '--trace']) {
    const k = rest.indexOf(flag);
    if (k >= 0) rest.splice(k, 1);
  }
  let runOverride = null;
  const runsIdx = rest.indexOf('--runs');
  if (runsIdx >= 0) {
    runOverride = parseInt(rest[runsIdx + 1], 10) || runOverride;
    rest.splice(runsIdx, 2);
  }
  const nums = rest.filter(a => /^\d+$/.test(a)).map(Number);

  const OC = loadEngine();
  // first number = maze, second number = run count
  const mazesWanted = nums.length ? [Math.min(Math.max(1, nums[0]), OC.LEVELS.length)]
    : OC.LEVELS.map((_, i) => i + 1);
  if (runOverride === null && nums.length > 1) runOverride = nums[1];
  const cap = mode === 'survive' ? 180 : CAP;
  const effSkill = mode === 'survive' ? 'greedy' : skill;
  console.log(`OVERCLOCK bot — mazes [${mazesWanted.join(',')}], mode ${mode}, skill ${effSkill}, 3 lives, ` +
    `fixed step ${(1 / STEP).toFixed(0)} Hz, seed ${baseSeed}, cap ${cap}s`);
  let firstMazeOk = null;

  for (const n of mazesWanted) {
    const idx = n - 1;
    const cfg = OC.LEVELS[idx];
    const runs = runOverride || (idx === 0 ? 30 : 12);
    const res = [];
    for (let r = 0; r < runs; r++) {
      res.push(playRun(OC, idx, baseSeed + r * 7919,
        { verbose, trace, mode, skill: effSkill, lives: mode === 'survive' ? 1 : 3,
          cap: mode === 'survive' ? 180 : CAP }));
    }
    const avg = res.reduce((a, x) => a + x.t, 0) / res.length;
    const min = Math.min(...res.map(x => x.t));
    const max = Math.max(...res.map(x => x.t));
    const clears = res.filter(x => x.cleared).length;
    const deaths = res.filter(x => x.died).length;
    const avgDeaths = res.reduce((a, x) => a + x.deaths, 0) / res.length;
    const avgPel = res.reduce((a, x) => a + x.pellets, 0) / res.length;
    console.log(`\nmaze ${n} ${cfg.name} — ${runs} runs`);
    console.log(`  ${mode === 'survive' ? 'survived' : 'survival'}  avg ${avg.toFixed(1)}s   min ${min.toFixed(1)}s   max ${max.toFixed(1)}s` +
      (mode === 'survive' ? `   (roamed, ${res.filter(x => x.cap).length}/${runs} hit the cap)` : ''));
    console.log(`  cleared    ${clears}/${runs}${clears ? ' (' + Math.round(100 * clears / runs) + '%)' : ''}` +
      `   died out ${deaths}/${runs}   avg deaths per run ${avgDeaths.toFixed(2)}`);
    console.log(`  pellets    avg ${avgPel.toFixed(1)}/${res[0].total}`);
    console.log(`  speed      player ${cfg.playerSpeed}/s daemon ${cfg.daemonSpeed}/s  ` +
      `fright ${cfg.fright}s  crew ${cfg.crew.length}`);
    const worstCrowd = Math.max(...res.map((x) => x.crowd.worst));
    const avgCrowd = res.reduce((a, x) => a + x.crowd.avg, 0) / res.length;
    console.log(`  crowding   avg ${avgCrowd.toFixed(2)} daemons within 2 tiles, worst ${worstCrowd}`);
    if (idx === 0) firstMazeOk = mode === 'survive' ? avg >= 60 : clears > 0;
  }

  if (mode === 'survive') {
    console.log('\n(survive mode runs the same flee rules but never finishes the maze:');
    console.log(' pellets are topped up, so the number measures raw dodging room.)');
  }
  if (firstMazeOk !== null) {
    console.log(`\nmaze 1 ${mode} requirement (avg >= 60s${mode === 'greedy' ? ' and some clears' : ''}): ` +
      (firstMazeOk ? 'PASS' : 'FAIL'));
  }
}

main();
