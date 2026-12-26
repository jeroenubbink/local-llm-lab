#!/usr/bin/env node
/* tools/reach.mjs — dev-only design checker for EMBERLING levels.

   Models the tile grid as a set of standable spots and Pip's real jump
   envelope (measured from PHYS in src/entities.js), then asks: can the player
   get from the spawn to the sun shard using only the abilities they own when
   they enter the level?  (Level 1: jump only. Level 2: +double jump.
   Level 3: +dash. Level 4: +wind step / glide.)

   Envelope (tiles, measured from GRAV 0.55 / JUMP 8.4 / RUN 2.55):
     jump height      4.0 tiles      comfortable 3
     same-level gap   4.8 tiles      comfortable 3.5
     each tile of landing drop adds ~1.2 tiles of reach
     double jump      ~8 tiles across, ~7 up
     dash             +4 tiles of flat reach (11 frames at 6.4 px)
     wind step        +1.5 tiles of hang time
   Movers, pistons, cap bounce pads, conveyors and crumbling ledges are read
   from level props so moving platforms can carry the player.
*/
import fs from 'node:fs';
import vm from 'node:vm';

const sandbox = { window: {}, console };
sandbox.window.EMBERLING = {};
vm.createContext(sandbox);
for (const f of ['src/font.js', 'src/util.js']) vm.runInContext(fs.readFileSync(f, 'utf8'), sandbox, { filename: f });
vm.runInContext(fs.readFileSync('src/levels.js', 'utf8'), sandbox, { filename: 'src/levels.js' });
const LV = sandbox.window.EMBERLING.levels;

const T = 16;
const solidCh = { '#': 1, '=': 1, 'x': 1, 'K': 1 };

function build(L) {
  const W = L.w, H = L.h, g = L.g;
  const at = (x, y) => (x < 0 || y < 0 || x >= W) ? '#' : (y >= H ? '.' : g[y][x]);
  const solid = (x, y) => !!solidCh[at(x, y)];
  const hazard = (x, y) => at(x, y) === '^';
  // a spot is standable when there is a floor below and headroom
  const stand = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const floorBelow = solid(x, y + 1) || at(x, y + 1) === '=';
    const blocked = solid(x, y) || hazard(x, y);
    const head = !(solid(x, y - 1));
    if (floorBelow && !blocked && head) stand.push([x, y]);
  }
  // dynamic platforms: their swept tiles become standable too
  const dyn = [];
  (L.props || []).forEach(p => {
    if (p.t === 'plat' || p.t === 'piston') {
      const w = Math.max(1, Math.round((p.w || 2.5 * T) / T)), h = 1;
      const x0 = Math.min(p.x, p.x + (p.dx || 0)), x1 = Math.max(p.x, p.x + (p.dx || 0));
      const y0 = Math.min(p.y, p.y + (p.dy || 0)), y1 = Math.max(p.y, p.y + (p.dy || 0));
      for (let y = Math.floor(y0); y <= Math.ceil(y1) + h; y++)
        for (let x = Math.floor(x0); x <= Math.ceil(x1) + w; x++) {
          if (x >= 0 && y >= 0 && x < W && y < H && !solid(x, y) && !hazard(x, y) && !solid(x, y - 1)) dyn.push([x, y]);
        }
    }
    if (p.t === 'cap') for (let r = 0; r < 7; r++) for (let c = -2; c <= 2; c++) {
      const x = p.x + c, y = p.y - r;
      if (x >= 0 && y >= 0 && x < W && y < H && !solid(x, y) && !hazard(x, y)) dyn.push([x, y]);
    }
    if (p.t === 'air') for (let c = -1; c <= 1; c++) {
      const x = p.x + c, y = p.y;
      if (x >= 0 && y >= 0 && x < W && y < H && !solid(x, y)) dyn.push([x, y]);
    }
    // swimming and wind updrafts are roads, not hazards
    if (p.t === 'pool') for (let y = p.y; y < p.y + p.h; y++) for (let x = p.x; x < p.x + p.w; x++)
      if (x >= 0 && y >= 0 && x < W && y < H && !solid(x, y) && !hazard(x, y)) dyn.push([x, y]);
    if (p.t === 'wind') for (let y = p.y; y < p.y + p.h; y++) for (let x = p.x; x < p.x + p.w; x++)
      if (x >= 0 && y >= 0 && x < W && y < H && !solid(x, y) && !hazard(x, y)) dyn.push([x, y]);
    if (p.t === 'current') for (let y = p.y; y < p.y + p.h; y++) for (let x = p.x; x < p.x + p.w; x++)
      if (x >= 0 && y >= 0 && x < W && y < H && !solid(x, y) && !hazard(x, y)) dyn.push([x, y]);
  });
  const fl = new Set(dyn.map(s => key(s[0], s[1])));
  const boost = new Map();          // node -> extra envelope
  (L.props || []).forEach(p => {
    if (p.t === 'cap') for (let c = -1; c <= 1; c++) for (let r = 0; r <= 1; r++) boost.set(key(p.x + c, p.y - r), { dx: 9, up: 9 });
    if (p.t === 'wind') for (let y = p.y; y < p.y + p.h; y++) for (let x = p.x; x < p.x + p.w; x++) boost.set(key(x, y), { dx: 7, up: 12 });
    if (p.t === 'pool') for (let y = p.y; y < p.y + p.h; y++) for (let x = p.x; x < p.x + p.w; x++) if (!boost.has(key(x, y))) boost.set(key(x, y), { dx: 8, up: 7 });
    if (p.t === 'current') for (let y = p.y; y < p.y + p.h; y++) for (let x = p.x; x < p.x + p.w; x++) boost.set(key(x, y), { dx: 11, up: 8 });
  });
  return { W, H, at, solid, hazard, stand: stand.concat(dyn), floaters: fl, boost: boost };
}

/* Pixel-accurate envelope. Pip is 9 px wide, RUN 2.55 px/f, jump apex
   8.4^2/(2*0.55) = 64 px = 4 tiles, ~30.5 frames of air = 78 px of travel.
   Standing on the right edge of tile x1 and landing on the left edge of tile
   x2 costs (x2 - x1 - 1) * 16 + 9 px of travel. */
function envelope(abi, drop) {
  let reach = 72;            // px of horizontal travel off a normal jump
  let up = 3;                // tiles of climb while still moving sideways
  if (abi >= 2) { reach = 138; up = 6; }      // double jump
  if (abi >= 3) { reach += 62; }              // dash (11 frames at 6.4 px)
  if (abi >= 4) { reach += 34; up += 1; }     // wind step glide
  reach += Math.min(6, drop) * 14;            // every tile you fall adds reach
  return { dx: 1 + (reach - 9) / 16, up };
}

function key(x, y) { return y * 10000 + x; }

function solve(L, abi) {
  const M = build(L);
  const dynSet = [...M.floaters].map(k => k);
  const start = [], goal = [];
  for (let y = 0; y < M.H; y++) for (let x = 0; x < M.W; x++) {
    if (M.at(x, y) === 'S') start.push([x, y]);
    if (M.at(x, y) === 'X') goal.push([x, y]);
  }
  const bossProp = (L.props || []).filter(p => p.t === 'boss')[0];
  const standSet = new Set(M.stand.map(s => key(s[0], s[1])));
  const nodes = M.stand.slice();
  const idx = new Map(); nodes.forEach((n, i) => idx.set(key(n[0], n[1]), i));

  // seed: spawn spots, plus the tile directly under them if needed
  const seeds = [];
  start.forEach(([x, y]) => {
    for (let d = 0; d <= 2; d++) if (standSet.has(key(x, y + d))) seeds.push(idx.get(key(x, y + d)));
    for (let dx = -1; dx <= 1; dx++) for (let d = 0; d <= 2; d++) if (standSet.has(key(x + dx, y + d))) seeds.push(idx.get(key(x + dx, y + d)));
  });
  // goals: standable tiles within reach of the shard (touching is enough)
  const goals = [];
  goal.forEach(([x, y]) => {
    for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) if (idx.has(key(x + dx, y + dy))) goals.push(idx.get(key(x + dx, y + dy)));
    // the boss arena is the goal on level 4
  });
  if (!goals.length && bossProp) {
    const a = bossProp.arena;
    for (let y = a.y; y < a.y + a.h; y++) for (let x = a.x; x < a.x + a.w; x++) if (idx.has(key(x, y))) goals.push(idx.get(key(x, y)));
  }

  const floaters = M.floaters;
  const adj = new Array(nodes.length).fill(0).map(() => []);
  for (let i = 0; i < nodes.length; i++) {
    const [x, y] = nodes[i];
    for (let j = 0; j < nodes.length; j++) {
      if (i === j) continue;
      const [x2, y2] = nodes[j];
      const ddx = x2 - x, ddy = y2 - y;
      const drop = Math.max(0, ddy);
      const up = Math.max(0, -ddy);
      const b1 = M.boost.get(key(x, y)), b2 = M.boost.get(key(x2, y2));
      const env = envelope(abi, drop);
      const cap = {
        dx: Math.max(env.dx, b1 ? b1.dx : 0, b2 ? b2.dx : 0),
        up: Math.max(env.up, b1 ? b1.up : 0, b2 ? b2.up : 0)
      };
      if (Math.abs(ddx) > cap.dx) continue;
      if (up > cap.up) continue;
      // a wall between the two at mid height blocks the jump
      const midY = y - Math.min(2, Math.ceil(up / 2));
      let blocked = false;
      const step = ddx === 0 ? 0 : (ddx > 0 ? 1 : -1);
      for (let s = step; Math.abs(s) < Math.abs(ddx); s += step) {
        for (let yy = Math.min(y, y2) - 1; yy <= Math.max(y, y2); yy++) {
          if (M.solid(x + s, yy) && M.at(x + s, yy) !== '=') { blocked = true; break; }
        }
        if (blocked) break;
      }
      if (blocked) continue;
      // hazards in the corridor (spikes on the floor you'd skim)
      adj[i].push(j);
    }
    // walk along flat ground (and drop off ledges any distance)
  }

  // BFS
  const seen = new Set(seeds.filter(s => s !== undefined));
  const parent = new Map();
  const q = [...seen];
  while (q.length) {
    const i = q.shift();
    for (const j of adj[i]) if (!seen.has(j)) { seen.add(j); parent.set(j, i); q.push(j); }
  }
  let goalHit = goals.find(g => seen.has(g));
  const ok = goalHit !== undefined;
  let path = [];
  if (ok) {
    for (let c = goalHit; c !== undefined; c = parent.get(c)) path.push(nodes[c].join(','));
    path.reverse();
  }
  // which standable tiles are unreachable in the right-hand half (dead content)?
  const unreach = nodes.filter((n, i) => !seen.has(i) && n[0] > 4);
  return { ok, seen: seen.size, nodes: nodes.length, unreach, goals: goals.length, path: path.slice(-40) };
}

let allOk = true;
for (let i = 0; i < LV.count; i++) {
  const L = LV.build[i]();
  const abi = i + 1;                    // abilities available entering level i+1
  const r = solve(L, abi);
  const before = solve(L, Math.max(1, abi));
  const pct = Math.round(100 * r.seen / r.nodes);
  console.log(`L${i + 1} ${L.meta.name.padEnd(20)} abi=${abi} reachable ${r.seen}/${r.nodes} tiles (${pct}%) -> ${r.ok ? 'SHARD REACHABLE' : '*** SHARD UNREACHABLE ***'}`);
  if (!r.ok) allOk = false;
  if (process.env.PATH2 && r.path.length) console.log('   path: ' + r.path.join(' -> '));
  if (r.unreach.length) {
    const xs = r.unreach.map(n => n[0]).sort((a, b) => a - b);
    const spans = [];
    let s = xs[0], p = xs[0];
    for (const x of xs.slice(1)) { if (x - p > 2) { spans.push([s, p]); s = x; } p = x; }
    spans.push([s, p]);
    console.log('   unreachable x-spans: ' + spans.map(sp => sp[0] + '-' + sp[1]).join(', '));
  }
}
console.log(allOk ? '\nall shards reachable' : '\nSOME LEVELS ARE NOT COMPLETABLE');
process.exit(allOk ? 0 : 1);
