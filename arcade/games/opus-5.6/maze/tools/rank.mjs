#!/usr/bin/env node
// Let the bots judge the searched layouts of a shape: OUT=dir node maze/tools/rank.mjs <shape> [games=60]. Prints the layouts that are best to play for a novice; energy = how good they look to gen.mjs.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'; import { fileURLToPath } from 'node:url'; import { load, play } from '../tests/bots.mjs'; import { dress } from './dress.mjs';
const IDX = ['hedge', 'glass', 'koi', 'root', 'orrery', 'moonwell'];
if (!isMainThread) {
  const { shape, list, n } = workerData, MW = load(), g = IDX.indexOf(shape), out = [];
  for (const l of list) { MW.Mazes[g] = { ...MW.Mazes[g], rows: dress(shape, l.g) }; let nc = 0, gd = 0, life = 0, deaths = 0; for (let s = 1; s <= n; s++) { const a = play(MW, g, 'novice', s), b = play(MW, g, 'greedy', s + 900); nc += a.clear; gd += b.clear && !b.deaths; deaths += a.deaths; life += a.lives.reduce((x, y) => x + y, 0); } out.push({ seed: l.seed, e: +l.e.toFixed(1), novice: Math.round(100 * nc / n), noDeath: Math.round(100 * gd / n), sPerDeath: Math.round(life / Math.max(1, deaths)), rows: MW.Mazes[g].rows }); }
  parentPort.postMessage(out);
} else {
  const [shape, n = '60', top = '3'] = process.argv.slice(2), seen = new Set(), all = JSON.parse(fs.readFileSync(path.join(process.env.OUT, `gen-${shape}.json`))).filter((l) => { const k = l.g.join(''); if (seen.has(k)) return false; seen.add(k); return true; }), J = +(process.env.JOBS ?? 4); try { os.setPriority(19); } catch {} // be a good neighbour: lowest priority, 4 workers unless JOBS says otherwise
  const r = (await Promise.all(Array.from({ length: J }, (_, i) => new Promise((res, rej) => { const w = new Worker(fileURLToPath(import.meta.url), { workerData: { shape, n: +n, list: all.filter((_, k) => k % J === i) } }); w.on('message', res); w.on('error', rej); })))).flat().sort((a, b) => b.novice + b.noDeath * 0.4 - b.e * 0.5 - (a.novice + a.noDeath * 0.4 - a.e * 0.5));
  console.log(shape, r.map((x) => `${x.seed}:${x.novice}/${x.noDeath}/${x.sPerDeath}s/e${x.e}`).join('  ')); for (const x of r.slice(0, +top)) console.log(`# ${shape} ${x.seed} novice ${x.novice}% noDeath ${x.noDeath}% energy ${x.e}\n` + x.rows.join('\n').replace(/x/g, ' ').replace(/#/g, '█').replace(/\./g, '·'));
}
