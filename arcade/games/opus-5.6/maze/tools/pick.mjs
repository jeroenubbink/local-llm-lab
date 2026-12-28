#!/usr/bin/env node
// Take a searched layout into layouts.json:  OUT=dir node maze/tools/pick.mjs hedge:193 koi:65 ...
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const f = path.join(path.dirname(fileURLToPath(import.meta.url)), 'layouts.json'), L = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f)) : {};
for (const a of process.argv.slice(2)) { const [t, seed] = a.split(':'), all = JSON.parse(fs.readFileSync(path.join(process.env.OUT, `gen-${t}.json`))), r = seed ? all.find((x) => x.seed === +seed) : all[0]; if (!r) throw new Error('no ' + a); L[t] = r.g; }
fs.writeFileSync(f, JSON.stringify(L, null, 1));
