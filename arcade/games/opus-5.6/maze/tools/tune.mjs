#!/usr/bin/env node
// Random search over the pressure settings of one garden towards target numbers.  node maze/tools/tune.mjs <garden 0-5> <novice clear%> <greedy no-death%> [seconds] [gloamMin] [gloamMax]
import os from 'node:os'; import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'; import { fileURLToPath } from 'node:url'; import { load, play } from '../tests/bots.mjs';
const [G, tn, tg, secs = '20', lo, hi] = isMainThread ? process.argv.slice(2) : workerData.argv;
if (!isMainThread) {
  const MW = load(), g = +G, base = JSON.parse(JSON.stringify(MW.Tuning.gardens[g])), R = Math.random, out = [], end = Date.now() + secs * 1000;
  while (Date.now() < end) {
    const c = { gloam: +(+lo + R() * (hi - lo)).toFixed(2), wit: +(0.6 + R() * 0.35).toFixed(2), nose: +(R()).toFixed(2), k: +(0.7 + R() * 0.7).toFixed(2), bloom: base.bloom };
    c.phases = base.phases.map(([a, b]) => [+(a / c.k).toFixed(1), +(b * c.k).toFixed(1)]); Object.assign(MW.Tuning.gardens[g], c); const n = 90; let nc = 0, gd = 0, gc = 0, near = 0;
    for (let s = 1; s <= n; s++) { const a = play(MW, g, 'novice', s), b = play(MW, g, 'greedy', s + 500); nc += a.clear; gc += b.clear; gd += b.clear && !b.deaths; near += a.stats.near; }
    out.push({ e: Math.abs(100 * nc / n - tn) + Math.abs(100 * gd / n - tg) * 0.6, novice: Math.round(100 * nc / n), greedy: Math.round(100 * gc / n), noDeath: Math.round(100 * gd / n), near: +(near / n).toFixed(1), c });
  }
  parentPort.postMessage(out);
} else { try { os.setPriority(19); } catch {} const J = +(process.env.JOBS ?? 4), all = (await Promise.all(Array.from({ length: J }, () => new Promise((r, j) => { const w = new Worker(fileURLToPath(import.meta.url), { workerData: { argv: process.argv.slice(2) } }); w.on('message', r); w.on('error', j); })))).flat().sort((a, b) => a.e - b.e); console.log(`garden ${+G + 1}: ${all.length} settings`); for (const r of all.slice(0, 4)) console.log(JSON.stringify(r)); }
