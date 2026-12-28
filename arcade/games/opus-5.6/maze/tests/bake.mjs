#!/usr/bin/env node
// Photographs the WebGL gardens for the Canvas2D fallback: maze/assets/baked/*.jpg plus their maze hashes in js/render/baked.js.
// Run it again after changing a maze or a material:  node maze/tests/bake.mjs   (needs python3 with Pillow)
import { execFileSync } from "node:child_process"; import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.."), tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bake-")), out = path.join(root, "maze/assets/baked"); fs.mkdirSync(out, { recursive: true });
const steps = []; for (let i = 0; i < 6; i++) steps.push(`eval:H.bake(${i})`, `shot:g${i}`); for (const s of ["title", "ending"]) steps.push(`eval:H.bake('${s}')`, `shot:${s}`);
const log = execFileSync("node", [path.join(root, "tools/play.mjs"), path.join(root, "maze/tests/art.html"), ...steps], { env: { ...process.env, FILE: "1", Q: "?garden=1&hq=1", SHOTS: tmp, LIMIT: "300", SIZE: "1920x1080" } }).toString(); console.log(log);
const found = [...log.matchAll(/=> \["(\w+)",(\d+)\]/g)].map((m) => [m[1], +m[2]]); if (found.length !== 6) throw new Error("expected 6 gardens, got " + found.length);
const names = [...found.map((f, i) => [`g${i}`, f[0]]), ["title", "title"], ["ending", "ending"]];
execFileSync("python3", ["-c", "import sys,json\nfrom PIL import Image\nfor a,b in json.loads(sys.argv[1]): Image.open(a).convert('RGB').save(b,quality=84,optimize=True,progressive=True)", JSON.stringify(names.map(([a, b]) => [path.join(tmp, a + ".png"), path.join(out, b + ".jpg")]))]);
fs.writeFileSync(path.join(root, "maze/js/render/baked.js"), `/* Written by tests/bake.mjs: which maze each picture in assets/baked was made from (MW.Render.hash). A mismatch = plain painted fallback. */\n(window.MW = window.MW || {}).BAKED = ${JSON.stringify(Object.fromEntries(found))};\n`);
fs.rmSync(tmp, { recursive: true, force: true }); console.log("baked", names.map((n) => n[1]).join(" "));
