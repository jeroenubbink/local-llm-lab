#!/usr/bin/env node
/* tools/levels.mjs — dev-only level inspector.
   node tools/levels.mjs [levelIndex] [x0] [x1]
   Prints the tile map slice and runs structural checks.
*/
import fs from 'node:fs';
import vm from 'node:vm';

const sandbox = { window: {}, console };
sandbox.window.EMBERLING = {};
vm.createContext(sandbox);
for (const f of ['src/font.js', 'src/util.js']) vm.runInContext(fs.readFileSync(f, 'utf8'), sandbox, { filename: f });
vm.runInContext(fs.readFileSync('src/levels.js', 'utf8'), sandbox, { filename: 'src/levels.js' });
const LV = sandbox.window.EMBERLING.levels;

const want = process.argv[2] === undefined ? null : +process.argv[2];
const x0 = +(process.argv[3] || 0), x1 = +(process.argv[4] || 999);

for (let i = 0; i < LV.count; i++) {
  if (want !== null && want !== i) continue;
  const L = LV.build[i]();
  const g = L.g, W = L.w, H = L.h;
  console.log(`\n=== L${i + 1} ${L.meta.name} ${W}x${H} theme=${L.meta.theme} song=${L.meta.song} props=${L.props.length} ===`);
  // structural checks
  let spawn = 0, exit = 0, cp = 0, motes = 0, hazards = 0, mobs = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = g[y][x];
    if (c === 'S') spawn++; else if (c === 'X') exit++; else if (c === 'P') cp++;
    else if (c === 'm') motes++; else if (c === '^' || c === 'x') hazards++;
    else if ('gbndj'.includes(c)) mobs++;
  }
  const boss = L.props.filter(p => p.t === 'boss').length;
  console.log(`spawn=${spawn} exit=${exit} checkpoints=${cp} motes=${motes} hazards=${hazards} mobs=${mobs} boss=${boss}`);
  const bad = [];
  if (spawn !== 1) bad.push('spawn count ' + spawn);
  if (L.meta.id === 4 ? (exit !== 0 || boss !== 1) : (exit !== 1 || boss !== 0)) bad.push('exit/boss mismatch (exit ' + exit + ' boss ' + boss + ')');
  // spawn / exit must not be inside a wall, and need a floor under them
  for (const [label, ch] of [['spawn', 'S'], ['exit', 'X']]) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (g[y][x] === ch) {
      if ('#='.includes(g[y][x])) bad.push(label + ' in wall');
      // the spawn needs real ground under it; the shard may float a little
      const reach = label === 'spawn' ? 1 : 3;
      let ground = 0;
      for (let d = 1; d <= reach; d++) if ('#='.includes((g[y + d] || {})[x] || '.')) ground = d;
      if (!ground) bad.push(`${label} at ${x},${y} has no floor within ${reach} rows`);
    }
  }
  // spikes need support under them
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (g[y][x] === '^' && !'#=x>'.includes(g[y + 1] ? g[y + 1][x] : '#')) bad.push(`floating spike ${x},${y}`);
  // props must be inside the map
  L.props.forEach((p, n) => {
    if (p.x < 0 || p.y < 0 || p.x >= W || p.y >= H) bad.push(`prop ${n} ${p.t} outside ${p.x},${p.y}`);
  });
  console.log(bad.length ? 'PROBLEMS:\n  ' + bad.slice(0, 30).join('\n  ') : 'structure ok');
  // map slice
  const a = Math.max(0, x0), b = Math.min(W, x1 === 999 ? W : x1);
  const head = '     ' + Array.from({ length: b - a }, (_, k) => k % 10 === 0 ? String(Math.floor((a + k) / 10) % 10) : ' ').join('');
  console.log(head);
  for (let y = 0; y < H; y++) {
    console.log(String(y).padStart(3) + '   ' + g[y].slice(a, b).map(c => c === '.' ? ' ' : c).join(''));
  }
}
