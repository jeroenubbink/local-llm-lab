#!/usr/bin/env node
// Writes tests/mazes.json (nest and outside exported as '#') and runs tools/mazecheck.py on it.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { execFileSync } from 'node:child_process'; import { createRequire } from 'node:module';
const here = path.dirname(fileURLToPath(import.meta.url)), MW = createRequire(import.meta.url)('../js/mazes.js'), f = path.join(here, 'mazes.json');
fs.writeFileSync(f, JSON.stringify(MW.Mazes.map((m) => m.rows.map((r) => r.replace(/[xH]/g, '#'))), null, 1));
const out = execFileSync('python3', [path.join(here, '../../tools/mazecheck.py'), f], { encoding: 'utf8' }); console.log(out);
const bad = out.trim().split('\n').filter((l) => !(/'dead_ends': 0/.test(l) && /'trap_cells': 0/.test(l) && /'open_2x2': 0/.test(l) && /'tunnels': [12],/.test(l) && +l.match(/'longest_corridor': (\d+)/)[1] <= 8));
console.log(bad.length ? 'FAIL\n' + bad.join('\n') : `all ${MW.Mazes.length} gardens pass`); process.exit(bad.length ? 1 : 0);
