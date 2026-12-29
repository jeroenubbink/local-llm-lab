/* LEGACY (round-1 era): validated the mirrored 14-column half-grid format the
   mazes used before round 2.  The current full-grid mazes are checked by
   `python3 mazecheck.py mazes.json` and loaded end-to-end by `node tools/bot.mjs`.
   Kept only for reference.  Original header: Maze validator: mirrors each left
   half, renders ASCII, checks playability. */
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
console.error('validate_mazes.mjs is legacy (round-1 half-grid format). Use: python3 mazecheck.py mazes.json');
process.exit(2);
const require = createRequire(import.meta.url);
const mod = require(join(dirname(fileURLToPath(import.meta.url)), '..', 'js', 'maze.js'));
const LEVELS = mod.OC ? mod.OC.LEVELS : mod.LEVELS;

const COLS = 28, ROWS = 24;
let allOk = true;

function mirror(half) {
  return half.map(r => r + r.split('').reverse().join(''));
}

const G = { '#': '█', '.': '·', o: '°', ' ': ' ', T: '⇢', G: '=', P: 'ø', H: 'h', b: '*' };

for (let li = 0; li < LEVELS.length; li++) {
  const L = LEVELS[li];
  const errs = [];
  if (L.half.length !== ROWS) errs.push(`rows=${L.half.length} want ${ROWS}`);
  L.half.forEach((r, i) => { if (r.length !== 14) errs.push(`row ${i} len=${r.length} want 14`); });
  if (errs.length) { report(L, [], errs, null); continue; }

  const full = mirror(L.half);
  const at = (c, r) => (r < 0 || r >= ROWS || c < 0 || c >= COLS ? '#' : full[r][c]);

  // find markers
  let P = null, gates = [], homes = [], bonus = [], tunnelRows = new Set(), powers = 0, dots = 0;
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const ch = at(c, r);
    if (ch === 'P') P = P || [c, r];
    if (ch === 'G') gates.push([c, r]);
    if (ch === 'H') homes.push([c, r]);
    if (ch === 'b') bonus.push([c, r]);
    if (ch === 'T') tunnelRows.add(r);
    if (ch === 'o') powers++;
    if (ch === '.') dots++;
  }
  if (!P) errs.push('no P spawn');
  if (gates.length === 0) errs.push('no gate G');
  if (gates.length % 2 !== 0) errs.push('gate tiles not symmetric: ' + gates.length);
  if (homes.length < 1) errs.push('no H berths');
  if (tunnelRows.size !== 1) errs.push('tunnel rows: ' + [...tunnelRows].join(',') + ' (want exactly 1)');

  // walkability
  const walk = (c, r, throughGate) => {
    const ch = at(c, r);
    if (ch === '#') return false;
    if (ch === 'G' && !throughGate) return false;
    return true;
  };
  function bfs(start, throughGate, tunnelWrap) {
    const seen = new Set(); const q = [start];
    seen.add(start[1] * COLS + start[0]);
    while (q.length) {
      const [c, r] = q.shift();
      for (const [dc, dr] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        let nc = c + dc, nr = r + dr;
        if (tunnelWrap && nr === [...tunnelRows][0]) {
          if (nc < 0) nc = COLS - 1;
          if (nc >= COLS) nc = 0;
        }
        if (!walk(nc, nr, throughGate)) continue;
        const k = nr * COLS + nc;
        if (seen.has(k)) continue;
        seen.add(k); q.push([nc, nr]);
      }
    }
    return seen;
  }
  let reach = null;
  if (P) {
    reach = bfs(P, false, true);
    let unreachDots = 0; const bad = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const ch = at(c, r);
      if ((ch === '.' || ch === 'o') && !reach.has(r * COLS + c)) { unreachDots++; bad.push(c + ',' + r); }
    }
    if (unreachDots) errs.push(`unreachable pellets: ${unreachDots} [${bad.join(' ')}]`);
    // daemons (through gate) must reach everything too
    const startD = homes[0] || [13, 12];
    const reachD = bfs(startD, true, true);
    let unreachForDaemon = 0; const badD = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (walk(c, r, false) && !reachD.has(r * COLS + c)) { unreachForDaemon++; badD.push(c + ',' + r); }
    }
    if (unreachForDaemon) errs.push(`cells daemons can't reach: ${unreachForDaemon} [${badD.slice(0, 30).join(' ')}]`);
    // pen must be sealed from the player: each gate touches exactly one player-reachable
    // outside cell; all other gate neighbours are wall or another gate
    for (const [gc, gr] of gates) {
      let outs = 0;
      for (const [dc, dr] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        const nc = gc + dc, nr = gr + dr;
        const ch = at(nc, nr);
        if (ch === 'G') continue;
        if (walk(nc, nr, false) && reach.has(nr * COLS + nc)) outs++;
      }
      if (outs !== 1) errs.push(`gate ${gc},${gr} has ${outs} open player sides (want 1)`);
    }
  }

  report(L, full, errs, reach);
}

function report(L, full, errs, reach) {
  console.log('='.repeat(70));
  console.log(L.name + '  ' + L.tagline);
  if (full) {
    let r1 = '    ', r2 = '    ';
    for (let c = 0; c < 28; c++) { r1 += (c % 10 === 0 ? String(Math.floor(c / 10)) : ' '); r2 += c % 10; }
    console.log(r1); console.log(r2);
    full.forEach((row, i) => {
      console.log(String(i).padStart(3) + '  ' + row.split('').map((ch, c) => {
        if (reach && ch !== '#' && ch !== 'G' && !reach.has(i * 28 + c)) return '!';
        return G[ch] || ch;
      }).join(''));
    });
  }
  if (errs.length) { allOk = false; console.log('PROBLEMS:\n  - ' + errs.join('\n  - ')); }
  else console.log('OK');
}
process.exit(allOk ? 0 : 1);
