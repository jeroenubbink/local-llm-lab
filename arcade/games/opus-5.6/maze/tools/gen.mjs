#!/usr/bin/env node
// Maze search. A garden = a silhouette of coarse cells, partitioned into wall pieces (polyominoes); the corridors are the borders between
// different pieces. A border always has two different faces beside it, so there are no dead ends and no trap corridors by construction. Local
// search then removes long corridors and shapes the rest.   node maze/tools/gen.mjs <shape> [seconds] [topN]
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import os from 'node:os'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { SHAPES } from './shapes.mjs';

export function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// coarse cell (i,j) covers wall tiles X[i]+1 .. X[i+1]-1; corridors run on the lines X[i], Y[j]
export function lines(widths, off) { const L = [off]; for (const w of widths) L.push(L.at(-1) + w + 1); return L; }

export function paint(sh, id) { // piece ids -> tile rows
  const nx = sh.cols.length, ny = sh.rows.length, X = lines(sh.cols, sh.x0 ?? 1), Y = lines(sh.rows, sh.y0 ?? 1), W = sh.W ?? X.at(-1) + 2, H = sh.H ?? Y.at(-1) + 2;
  const g = Array.from({ length: H }, () => Array(W).fill('x')), at = (i, j) => (i < 0 || j < 0 || i >= nx || j >= ny ? 0 : id[j * nx + i]);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (at(i, j)) for (let y = Y[j] + 1; y < Y[j + 1]; y++) for (let x = X[i] + 1; x < X[i + 1]; x++) g[y][x] = '#';
  const mark = (x, y, a, b) => { if (a !== b) g[y][x] = '.'; else if (a) g[y][x] = '#'; };
  for (let j = 0; j < ny; j++) for (let i = 0; i <= nx; i++) for (let y = Y[j] + 1; y < Y[j + 1]; y++) mark(X[i], y, at(i - 1, j), at(i, j));
  for (let j = 0; j <= ny; j++) for (let i = 0; i < nx; i++) for (let x = X[i] + 1; x < X[i + 1]; x++) mark(x, Y[j], at(i, j - 1), at(i, j));
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const a = at(i - 1, j - 1), b = at(i, j - 1), c = at(i - 1, j), d = at(i, j); if (a === b && b === c && c === d) { if (a) g[Y[j]][X[i]] = '#'; } else g[Y[j]][X[i]] = '.'; }
  for (const [y, len] of sh.tunnelRows ?? []) { // arms from the outermost corridor to both edges of the grid
    let a = 0; while (a < W && g[y][a] !== '.') a++; let b = W - 1; while (b >= 0 && g[y][b] !== '.') b--; for (let x = 0; x < a; x++) g[y][x] = ' '; for (let x = b + 1; x < W; x++) g[y][x] = ' ';
  }
  return g;
}

const isFloor = (ch) => ch !== '#' && ch !== 'x' && ch !== 'H';
export function measure(g) {
  const H = g.length, W = g[0].length, F = (r, c) => r >= 0 && r < H && isFloor(g[r][((c % W) + W) % W]) && (c >= 0 && c < W ? true : isFloor(g[r][0]) && isFloor(g[r][W - 1]));
  const deg = new Map(); let cells = 0; const D = [[0, 1], [1, 0], [0, -1], [-1, 0]];
  const key = (r, c) => r * W + ((c % W) + W) % W;
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) if (isFloor(g[r][c])) { cells++; let d = 0; for (const [a, b] of D) if (F(r + a, c + b)) d++; deg.set(key(r, c), d); }
  let dead = 0, junc = 0, four = 0, open = 0; for (const d of deg.values()) { if (d <= 1) dead++; if (d >= 3) junc++; if (d === 4) four++; }
  for (let r = 0; r < H - 1; r++) for (let c = 0; c < W - 1; c++) if (isFloor(g[r][c]) && isFloor(g[r][c + 1]) && isFloor(g[r + 1][c]) && isFloor(g[r + 1][c + 1])) open++;
  const seen = new Set(), runs = [];
  for (const [k, d] of deg) { if (d !== 2 || seen.has(k)) continue; const st = [k]; seen.add(k); let n = 0; while (st.length) { const q = st.pop(); n++; const r = (q / W) | 0, c = q % W; for (const [a, b] of D) if (F(r + a, c + b)) { const kk = key(r + a, c + b); if (deg.get(kk) === 2 && !seen.has(kk)) { seen.add(kk); st.push(kk); } } } runs.push(n); }
  // connected?
  const first = deg.keys().next().value, vis = new Set([first]), st = [first]; while (st.length) { const q = st.pop(), r = (q / W) | 0, c = q % W; for (const [a, b] of D) if (F(r + a, c + b)) { const kk = key(r + a, c + b); if (!vis.has(kk)) { vis.add(kk); st.push(kk); } } }
  // straight lines longer than 9 tiles look (and play) like a lattice
  let straight = 0, longStraight = 0; for (const [dr, dc] of [[0, 1], [1, 0]]) for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) if (isFloor(g[r][c]) && !(r - dr >= 0 && c - dc >= 0 && isFloor(g[r - dr][c - dc]))) { let n = 0, a = r, b = c; while (a < H && b < W && isFloor(g[a][b])) { n++; a += dr; b += dc; } if (n > 11) longStraight += n - 11; straight = Math.max(straight, n); }
  return { cells, dead, junc, four, open, runs, longest: Math.max(0, ...runs), connected: vis.size === cells, straight, longStraight };
}

function makeSolver(sh, seed) {
  const R = rng(seed), nx = sh.cols.length, ny = sh.rows.length, n = nx * ny, id = new Int16Array(n), fixed = new Uint8Array(n);
  // mask: 0 outside, 1 free, letters = fixed pieces (nest 'N', ponds 'A','B'..)
  const letters = {}; let nextId = 1;
  sh.mask.forEach((row, j) => [...row].forEach((ch, i) => { const k = j * nx + i; if (ch === ' ') return; if (ch === '*') { id[k] = -1; return; } letters[ch] ??= nextId++; id[k] = letters[ch]; fixed[k] = 1; }));
  const mir = (k) => { const i = k % nx, j = (k / nx) | 0; switch (sh.sym) { case 'lr': return [j * nx + (nx - 1 - i)]; case 'tb': return [(ny - 1 - j) * nx + i]; case 'rot': return [(ny - 1 - j) * nx + (nx - 1 - i)]; case 'both': return [j * nx + (nx - 1 - i), (ny - 1 - j) * nx + i, (ny - 1 - j) * nx + (nx - 1 - i)]; default: return []; } };
  const nbs = (k) => { const i = k % nx, j = (k / nx) | 0, o = []; if (i) o.push(k - 1); if (i < nx - 1) o.push(k + 1); if (j) o.push(k - nx); if (j < ny - 1) o.push(k + nx); return o; };
  const free = []; for (let k = 0; k < n; k++) if (id[k] === -1) free.push(k);
  // a piece and its mirror images carry linked ids: grow a piece in one half, copy to the others
  const partner = new Map();
  function assign(k, p) { // p = piece id; mirrored cells get the mirrored piece id
    id[k] = p; mir(k).forEach((q, s) => { if (id[q] === 0 || fixed[q] || q === k) return; const key = p * 4 + s; if (!partner.has(key)) partner.set(key, nextId++); if (id[q] === -1 || true) id[q] = partner.get(key); });
  }
  function build() {
    const order = free.slice().sort(() => R() - 0.5);
    for (const k0 of order) {
      if (id[k0] !== -1) continue; const p = nextId++; const straddle = mir(k0).some((q) => q === k0 || nbs(k0).includes(q)) && R() < 0.6;
      if (straddle) { mir(k0).forEach((q, s) => partner.set(p * 4 + s, p)); }
      let size = 1 + ((R() * (sh.maxPiece ?? 5)) | 0); const mine = [k0]; assign(k0, p);
      while (size-- > 1) { const c = []; for (const q of mine) for (const z of nbs(q)) if (id[z] === -1) c.push(z); if (!c.length) break; const z = c[(R() * c.length) | 0]; if (id[z] !== -1) continue; assign(z, p); mine.push(z); }
    }
  }
  build();
  function components() { // re-label so every piece is connected (mirroring can split ids)
    const lab = new Int16Array(n); let L = 0; const sizes = [0];
    for (let k = 0; k < n; k++) { if (!id[k] || lab[k]) continue; const st = [k]; lab[k] = ++L; let s = 0; while (st.length) { const q = st.pop(); s++; for (const z of nbs(q)) if (id[z] === id[k] && !lab[z]) { lab[z] = L; st.push(z); } } sizes.push(s); } return { lab, sizes };
  }
  function energy() {
    const { lab, sizes } = components(); const g = paint(sh, lab), m = measure(g); let e = 0;
    e += m.dead * 60 + m.open * 60 + (m.connected ? 0 : 300);
    const lim = 8; let mean = 0; for (const r of m.runs) { if (r > lim) e += 14 * (r - lim); mean += r; } mean /= m.runs.length || 1;
    let vr = 0; for (const r of m.runs) vr += (r - mean) ** 2; vr = Math.sqrt(vr / (m.runs.length || 1));
    e += Math.max(0, (sh.minVar ?? 1.7) - vr) * 14; // lengths must vary
    e += Math.max(0, m.cells / m.junc - (sh.tpj ?? 5)) * 40 + Math.max(0, 3.7 - m.cells / m.junc) * 40; // enough choices, but no grid
    e += Math.max(0, m.four - (sh.maxFour ?? 6)) * 3; // crossings are strong places: few
    e += m.longStraight * 1.6; // broken sight lines
    const cnt = {}; for (let s = 1; s < sizes.length; s++) { const z = sizes[s]; cnt[z] = (cnt[z] ?? 0) + 1; if (z === 1) e += sh.oneCost ?? 2.2; } const pieces = sizes.length - 1; for (const z in cnt) e += Math.max(0, cnt[z] / pieces - 0.4) * 30;
    // plain bars and squares are dull, bends and T's are not
    for (let s = 1; s < sizes.length; s++) if (sizes[s] >= 5 && !Object.values(letters).length) e += (sizes[s] - 4) * 0.5;
    return { e, g, m };
  }
  let cur = energy(), best = cur, bestId = id.slice();
  return {
    run(iter) {
      for (let t = 0; t < iter; t++) {
        const Tm = 9 * (1 - t / iter) ** 2 + 0.05, save = id.slice(), k = free[(R() * free.length) | 0], c = nbs(k).filter((z) => id[z] && id[z] !== id[k] && !fixed[z]);
        const r = R();
        if (r < 0.75 && c.length) { const z = c[(R() * c.length) | 0], p = id[z]; id[k] = p; mirrorTo(k, z); }
        else if (r < 0.9) { id[k] = nextId++; mir(k).forEach((q) => { if (q !== k && !fixed[q]) id[q] = nbs(k).includes(q) && R() < 0.6 ? id[k] : nextId++; }); }
        else if (c.length) { const z = c[(R() * c.length) | 0], a = id[k], b = id[z], ma = mir(k).map((q) => [id[q], 0]), mb = mir(z).map((q) => id[q]); for (let q = 0; q < n; q++) { if (id[q] === a) id[q] = b; } ma.forEach(([x], s) => { if (fixed[mir(k)[s]] || fixed[mir(z)[s]]) return; for (let q = 0; q < n; q++) if (id[q] === x && x !== b) id[q] = mb[s]; }); }
        else continue;
        if (nextId > 30000) { const map = new Map(); let q = 1; for (let z = 0; z < n; z++) if (id[z]) { if (!map.has(id[z])) map.set(id[z], q++); id[z] = map.get(id[z]); } nextId = q; }
        // keep separate components separate ids
        const { lab } = components(); for (let q = 0; q < n; q++) id[q] = lab[q] ; nextId = Math.max(...lab) + 1;
        const nw = energy(); if (nw.e <= cur.e || R() < Math.exp((cur.e - nw.e) / Tm)) { cur = nw; if (nw.e < best.e) { best = nw; bestId = id.slice(); } } else id.set(save);
      }
      return best;
    },
  };
  function mirrorTo(k, z) { const a = mir(k), b = mir(z); a.forEach((q, s) => { if (!fixed[q] && q !== k && id[b[s]]) id[q] = id[b[s]]; }); }
}

if (!isMainThread && workerData?.until) {
  const { shape, seed0, until } = workerData, sh = SHAPES[shape]; const out = []; let s = seed0;
  while (Date.now() < until) { const b = makeSolver(sh, s).run(sh.iter ?? 2600); out.push({ seed: s, e: b.e, g: b.g.map((r) => r.join('')), m: { ...b.m, runs: undefined } }); s += 64; }
  parentPort.postMessage(out.sort((a, b) => a.e - b.e).slice(0, 12));
} else if (isMainThread && process.argv[1] === fileURLToPath(import.meta.url)) {
  const [shape, secs = '15', top = '3'] = process.argv.slice(2), until = Date.now() + secs * 1000, nW = +(process.env.JOBS ?? 4); try { os.setPriority(19); } catch {} // be a good neighbour: lowest priority, 4 workers unless JOBS says otherwise
  const all = (await Promise.all(Array.from({ length: nW }, (_, i) => new Promise((res, rej) => { const w = new Worker(fileURLToPath(import.meta.url), { workerData: { shape, seed0: i + 1 + (+(process.env.SEED ?? 0)) * 100000, until } }); w.on('message', res); w.on('error', rej); })))).flat().sort((a, b) => a.e - b.e);
  const outDir = process.env.OUT ?? os.tmpdir(); fs.writeFileSync(path.join(outDir, `gen-${shape}.json`), JSON.stringify(all.slice(0, 40)));
  for (const r of all.slice(0, +top)) { console.log(`# ${shape} seed ${r.seed} energy ${r.e.toFixed(1)} ${JSON.stringify(r.m)}`); console.log(r.g.join('\n').replace(/x/g, ' ').replace(/#/g, '█').replace(/\./g, '·')); }
}
