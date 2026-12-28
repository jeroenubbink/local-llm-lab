#!/usr/bin/env node
// Bot games on all cores.  node maze/tests/bots.mjs [games per garden=200] [novice|greedy|careful|all] [gardens=0,1,2,3,4,5]   env: JOBS, LOOP, GENTLE=1
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'; import os from 'node:os'; import { fileURLToPath } from 'node:url'; import { createRequire } from 'node:module';
const req = createRequire(import.meta.url);
export function load() { req('../js/mazes.js'); req('../js/sim.js'); const MW = req('../js/bot.js'), t = process.env.TUNE && JSON.parse(process.env.TUNE); if (t) for (const k in t) if (k === 'gardens') for (const g in t.gardens) Object.assign(MW.Tuning.gardens[g], t.gardens[g]); else MW.Tuning[k] = t[k]; return MW; } // TUNE='{"catchR":0.5,"gardens":{"0":{"gloam":5.2}}}' for experiments
export function play(MW, garden, kind, seed, opt = {}) {
  const S = MW.Sim.create({ garden, seed, ...opt }), bot = MW.Bot.create(kind, seed); const lives = []; let t0 = 0, by = [], ev = {}, k = 0, ticks = 0, tense = 0, stacked = 0;
  while (S.phase !== 'clear' && S.phase !== 'over' && S.time < 600) { S.step(bot.think(S)); for (const e of S.events) { ev[e.t] = (ev[e.t] ?? 0) + 1; if (e.t === 'go') t0 = S.time; if (e.t === 'death') { lives.push(S.time - t0); by.push(e.by); } } S.events.length = 0;
    if (S.phase === 'play' && ++k % 12 === 0) { ticks++; if (S.danger > 0.45) tense++; const h = S.gloams.filter((g) => g.mode === 'hunt'); if (h.some((a, i) => h.some((b, j) => j > i && Math.abs(a.x - b.x) + Math.abs(a.y - b.y) < 1.6))) stacked++; } }
  if (S.phase === 'clear') lives.push(S.time - t0);
  return { clear: S.phase === 'clear', deaths: S.deaths, time: S.time, lives, score: S.score, by, left: S.dewLeft / S.dewTotal, ev, stats: S.stats, tense: tense / ticks, stacked: stacked / ticks, lives2: S.lives };
}
if (!isMainThread && workerData?.jobs) { const MW = load(); parentPort.postMessage(workerData.jobs.map((j) => ({ ...j, r: play(MW, j.garden, j.kind, j.seed, j.opt) }))); }
else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [n = '200', which = 'all', gs = '0,1,2,3,4,5'] = process.argv.slice(2), kinds = which === 'all' ? ['novice', 'greedy', 'careful'] : [which], opt = { loop: +(process.env.LOOP ?? 0), gentle: !!process.env.GENTLE }, jobs = [];
  for (const g of gs.split(',')) for (const kind of kinds) for (let s = 1; s <= +n; s++) jobs.push({ garden: +g, kind, seed: s, opt });
  try { os.setPriority(19); } catch {} // be a good neighbour: lowest priority, 4 workers unless JOBS says otherwise
  const J = +(process.env.JOBS ?? 4), parts = Array.from({ length: J }, (_, i) => jobs.filter((_, k) => k % J === i));
  const all = (await Promise.all(parts.map((p) => new Promise((res, rej) => { const w = new Worker(fileURLToPath(import.meta.url), { workerData: { jobs: p } }); w.on('message', res); w.on('error', rej); })))).flat();
  const avg = (a) => a.reduce((x, y) => x + y, 0) / (a.length || 1);
  console.log('(s/death = seconds of play per life lost)\nbot      garden  clear%  noDeath%  s/death  deaths  clear time  left%  score   flits near unravel gifts tense% stack%  killers b/h/l/f');
  for (const kind of kinds) for (const g of gs.split(',')) { const r = all.filter((x) => x.garden === +g && x.kind === kind).map((x) => x.r), c = r.filter((x) => x.clear), by = r.flatMap((x) => x.by), P = (id) => Math.round(100 * by.filter((b) => b === id).length / (by.length || 1));
    console.log(kind.padEnd(8), String(+g + 1).padStart(4), String(Math.round(100 * c.length / r.length)).padStart(9), String(Math.round(100 * r.filter((x) => x.clear && !x.deaths).length / r.length)).padStart(8), (r.reduce((a, x) => a + x.lives.reduce((p, q) => p + q, 0), 0) / Math.max(1, by.length)).toFixed(0).padStart(8), avg(r.map((x) => x.deaths)).toFixed(1).padStart(7), avg(c.map((x) => x.time)).toFixed(0).padStart(9), (100 * avg(r.map((x) => x.left))).toFixed(0).padStart(8), avg(r.map((x) => x.score)).toFixed(0).padStart(8), avg(r.map((x) => x.stats.flits)).toFixed(1).padStart(6), avg(r.map((x) => x.stats.near)).toFixed(1).padStart(4), avg(r.map((x) => x.stats.unravelled)).toFixed(1).padStart(6), avg(r.map((x) => x.stats.gifts)).toFixed(1).padStart(6), (100 * avg(r.map((x) => x.tense))).toFixed(0).padStart(5), (100 * avg(r.map((x) => x.stacked))).toFixed(0).padStart(5), '    ', ['bramble', 'hush', 'loom', 'fidget'].map(P).join('/')); }
}

// whole runs: lives and score carry over; how far does one get?  RUNS=60 node maze/tests/bots.mjs 1 careful 0
if (isMainThread && process.env.RUNS) { const MW = load(); for (const kind of ['novice', 'greedy', 'careful']) { const reach = Array(13).fill(0), scores = []; for (let s = 1; s <= +process.env.RUNS; s++) { let score = 0, lives = 3, g = 0; while (g < 12) { reach[g]++; const r = play(MW, g % 6, kind, s * 13 + g, { score, lives, loop: g >= 6 ? 1 : 0 }); score = r.score; lives = r.lives2; if (!r.clear) break; g++; } if (g === 12) reach[12]++; scores.push(score); } scores.sort((a, b) => a - b); console.log(`runs ${kind.padEnd(8)} reach garden 1..6 | second night 1..6 | cleared: ${reach.map((v) => Math.round(100 * v / process.env.RUNS)).join(' ')}   score median ${scores[scores.length >> 1]} best ${scores.at(-1)}`); } }
