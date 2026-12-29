/* Fairness probe: when a human flicks a direction anywhere inside the tile
   before a junction, does the maze actually take the turn?
   Random trigger point inside the tile, random legal turn, same engine. */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const ctx = vm.createContext({ console, Math, JSON, Object, Array, Float32Array, Uint8Array, Set, Map, performance });
for (const f of ['js/utils.js', 'js/mazes.js', 'js/levels.js', 'js/maze.js', 'js/entities.js']) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
}
const { OC } = ctx;
const STEP = 1 / 120;

function junctions(maze) {
  const out = [];
  for (let r = 0; r < OC.ROWS; r++) {
    for (let c = 0; c < OC.COLS; c++) {
      if (maze.grid[r * OC.COLS + c] !== 0) continue;
      if (maze.neighbors(c, r, 'player').length >= 3) out.push({ c, r });
    }
  }
  return out;
}

function trial(OC, levelIdx, rng) {
  const sim = new OC.Sim(levelIdx, { trail: false });
  const maze = sim.maze;
  const js = junctions(maze);
  const J = js[Math.floor(rng() * js.length)];
  const opts = maze.neighbors(J.c, J.r, 'player');
  if (opts.length < 3) return null;
  const entry = opts[Math.floor(rng() * opts.length)];
  const exits = opts.filter((o) => !(o.c === entry.c && o.r === entry.r));
  const exit = exits[Math.floor(rng() * exits.length)];
  const dirToJ = OC.opposite[entry.dir];        // neighbours report J -> neighbour

  // stand one tile before the junction, walking into it
  const p = sim.player;
  p.x = entry.c; p.y = entry.r; p.tile = entry.r * OC.COLS + entry.c;
  p.dir = dirToJ; p.want = null; p.blocked = false;
  if (p.trail) p.trail.length = 0;
  for (const d of sim.daemons) { d.state = 'home'; d.releaseAt = 1e9; }

  // where inside the tile the finger moves: anywhere from just before the
  // junction up to half a tile past its centre, which is what real players do
  const trigger = rng() * 1.45 - 0.1;
  const sign = { right: 1, left: -1, down: 1, up: -1 }[dirToJ];
  const axis = (dirToJ === 'left' || dirToJ === 'right') ? 'x' : 'y';
  const base = (dirToJ === 'left' || dirToJ === 'right') ? entry.c : entry.r;
  let fired = false;
  for (let s = 0; s < 400; s++) {
    const prog = sign * ((axis === 'x' ? p.x : p.y) - base) + 1;   // 0 entry .. 1 junction .. 2 beyond
    if (!fired && prog >= trigger) { p.queue(exit.dir); fired = true; }
    sim.update(STEP);
    const tx = Math.round(p.x), ty = Math.round(p.y);
    if (tx !== entry.c || ty !== entry.r) {
      if (tx === J.c && ty === J.r) continue;        // still standing on the junction
      return { took: p.dir === exit.dir, dir: p.dir, want: exit.dir, trigger: +trigger.toFixed(2) };
    }
  }
  return null;                                      // never got past the junction
}

/* Reverse probe: a U-turn must work instantly, anywhere in a corridor. */
function reverseTrial(OC, levelIdx, rng) {
  const sim = new OC.Sim(levelIdx, { trail: false });
  const maze = sim.maze;
  const spots = [];
  for (let r = 0; r < OC.ROWS; r++) {
    for (let c = 0; c < OC.COLS; c++) {
      if (maze.grid[r * OC.COLS + c] !== 0) continue;
      const n = maze.neighbors(c, r, 'player');
      if (n.length >= 1) spots.push({ c, r, dirs: n.map((o) => o.dir) });
    }
  }
  const sp = spots[Math.floor(rng() * spots.length)];
  const inDir = OC.opposite[sp.dirs[Math.floor(rng() * sp.dirs.length)]];
  const p = sim.player;
  p.x = sp.c; p.y = sp.r; p.tile = sp.r * OC.COLS + sp.c;
  p.dir = inDir; p.want = null; p.blocked = false;
  for (const d of sim.daemons) { d.state = 'home'; d.releaseAt = 1e9; }
  const steps = Math.floor(rng() * 18);            // stop anywhere inside the tile
  for (let s = 0; s < steps; s++) sim.update(STEP);
  const before = p.dir;
  p.queue(OC.opposite[before]);
  sim.update(STEP);
  return p.dir === OC.opposite[before];
}

for (let level = 0; level < OC.LEVELS.length; level++) {
  let rng = (() => { let s = 12345 + level * 7; return () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff; })();
  let ok = 0, n = 0;
  for (let i = 0; i < 1500; i++) {
    const t = trial(OC, level, rng);
    if (!t) continue;
    n++; if (t.took) ok++;
  }
  let rok = 0, rn = 0;
  for (let i = 0; i < 1500; i++) {
    const r = reverseTrial(OC, level, rng);
    if (r === null) continue;
    rn++; if (r) rok++;
  }
  console.log(`maze ${level + 1} ${OC.LEVELS[level].name.padEnd(15)} turns taken ${ok}/${n} = ${(100 * ok / n).toFixed(1)}%   ` +
    `reversals ${rok}/${rn} = ${(100 * rok / rn).toFixed(1)}%`);
}
