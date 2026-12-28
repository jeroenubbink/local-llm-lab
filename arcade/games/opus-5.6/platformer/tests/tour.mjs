#!/usr/bin/env node
// Pictures of a whole level along the bot's route.  node platformer/tests/tour.mjs LEVEL [every=4] [from=0] [to=200] [outdir]  -> contact sheets sheet-LEVEL-N.png (needs python3 with Pillow)
import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const [lv = '1', every = '4', from = '0', to = '200', out = fs.mkdtempSync(path.join(os.tmpdir(), 'tour-'))] = process.argv.slice(2), root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
fs.mkdirSync(out, { recursive: true }); const steps = [], names = []; for (let t = Math.max(+from, 0.3), i = 0; t <= +to; t += +every, i++) { names.push(`l${lv}_${String(i).padStart(3, '0')}`); steps.push(`eval:T.to(${t})`, `shot:${names.at(-1)}`); }
const log = execFileSync('node', [path.join(root, 'tools/play.mjs'), path.join(root, 'platformer/tests/world.html'), 'wait:1500', ...steps], { encoding: 'utf8', env: { SIZE: '1280x720', LIMIT: '400', FILE: '1', ...process.env, SHOTS: out, Q: `?l=${lv - 1}&tour=1&n=1${process.env.EXTRA ?? ''}` }, maxBuffer: 1e8 });
const notes = [...log.matchAll(/=> "?([^"\n]*)/g)].map((m) => m[1]); console.log(log.split('\n').filter((l) => !/^(screenshot|eval)/.test(l)).join('\n').slice(0, 1500)); notes.forEach((n, i) => console.log(names[i], n));
let last = notes.findIndex((n) => / exit /.test(n)); if (last < 0) last = notes.length - 1;
execFileSync('python3', ['-c', `
import sys
from PIL import Image, ImageDraw
d, lv, names, notes = sys.argv[1], sys.argv[2], sys.argv[3].split('|'), sys.argv[4].split('|')
for k in range(0, len(names), 8):
    part = names[k:k+8]; o = Image.new('RGB', (1920, 540 * ((len(part) + 1) // 2)))
    for i, n in enumerate(part):
        o.paste(Image.open(f'{d}/{n}.png').convert('RGB').resize((960, 540), Image.LANCZOS), ((i % 2) * 960, (i // 2) * 540)); ImageDraw.Draw(o).text(((i % 2) * 960 + 8, (i // 2) * 540 + 6), notes[k + i], fill=(255, 255, 0))
    o.save(f'{d}/sheet-{lv}-{k // 8}.png'); print(f'{d}/sheet-{lv}-{k // 8}.png')
`, out, lv, names.slice(0, last + 1).join('|'), notes.slice(0, last + 1).join('|')], { stdio: 'inherit' });
