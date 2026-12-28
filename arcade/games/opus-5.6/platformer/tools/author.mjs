// Small authoring kit: draw a level with stamps, write it out as a readable js/levels/levelN.js (that file is what the game uses).
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
export class Grid {
  constructor(w, h) { this.w = w; this.h = h; this.g = Array.from({ length: h }, () => Array(w).fill(" ")); this.ents = []; this.regions = []; this.ox = 0; this.oy = 0; } // ox, oy: everything drawn from now on is shifted by this
  get(x, y) { return this.g[y + this.oy]?.[x + this.ox] ?? "#"; }
  set(x, y, c) { x += this.ox; y += this.oy; if (y >= 0 && y < this.h && x >= 0 && x < this.w) this.g[y][x] = c; return this; }
  rect(x, y, w, h, c = "#") { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.set(i, j, c); return this; }
  clear(x, y, w, h) { return this.rect(x, y, w, h, " "); }
  /** solid from row top down to the bottom (or to row `to`, inclusive) over columns x0..x1 inclusive */
  land(x0, x1, top, c = "#", to = this.h - 1 - this.oy) { return this.rect(x0, top, x1 - x0 + 1, to - top + 1, c); }
  /** row of char c over x0..x1 */
  row(x0, x1, y, c = "=") { for (let x = x0; x <= x1; x++) this.set(x, y, c); return this; }
  /** put only on empty cells */
  soft(x, y, c) { x = Math.round(x); y = Math.round(y); if (" ~".includes(this.get(x, y))) this.set(x, y, c); return this; }
  /** n buttons along a parabola from (x0,y0) to (x1,y1) rising `up` tiles above the straight line */
  arc(x0, y0, x1, y1, up, n) { for (let i = 0; i < n; i++) { const t = n === 1 ? 0.5 : i / (n - 1); this.soft(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t - up * 4 * t * (1 - t), "o"); } return this; }
  line(x0, y0, x1, y1, n) { return this.arc(x0, y0, x1, y1, 0, n); }
  ent(type, x, y, p = {}) { const m = (q) => [q[0] + this.ox, q[1] + this.oy]; this.ents.push({ type, x: x + this.ox, y: y + this.oy, ...p, ...(p.path ? { path: p.path.map(m) } : {}) }); return this; }
  prop(kind, x, y, p = {}) { return this.ent("prop", x, y, { kind, ...p }); }
  sign(x, y, text, icon) { return this.ent("sign", x, y, { text, icon }); }
  reg(type, x, y, w, h, p = {}) { this.regions.push({ type, x: x + this.ox, y: y + this.oy, w, h, ...p }); return this; }
  /** floating island: flat top of width w at row y, an underside that steps down to one or two low points (steps at least 2 wide) */
  island(x, y, w, d, seed = 7, c = "#") { const low = 0.32 + ((seed * 37) % 36) / 100, lowB = low > 0.5 ? low - 0.33 : low + 0.33; for (let i = 0; i < w; i += 2) { const t = (i + 1) / w, a = 1 - Math.abs(t - low) / Math.max(low, 1 - low), b = 1 - Math.abs(t - lowB) / Math.max(lowB, 1 - lowB); const k = i === 0 || i >= w - 2 ? 1 : Math.max(2, Math.round(Math.max(Math.pow(Math.max(0, a), 1.15) * d, Math.pow(Math.max(0, b), 1.6) * (d - 1)))); this.rect(x + i, y, Math.min(2, w - i), k, c); } return this; }
  /** cave: carve rows top..bot over x0..x1 with a wobbling ceiling (never lower than top + 1) */
  cave(x0, x1, top, bot, seed = 3) { let s = seed; for (let x = x0; x <= x1; x++) { s = (s * 1103515245 + 12345) & 0x7fffffff; const d = Math.round(Math.sin(x * 0.55 + seed) * 0.6 + Math.sin(x * 0.21) * 0.6); this.clear(x, top - Math.max(0, d), 1, bot - top + 1 + Math.max(0, d)); } return this; }
  /** columns under roof eaves that would be a bottomless slit: fill them level with the lower neighbour */
  cracks() { this.ox = this.oy = 0; const H = this.h - 1, top = (x) => { let y = H; while (y > 0 && "#%".includes(this.get(x, y - 1))) y--; return y; }; for (let x = 0; x < this.w; x++) if (this.g[H][x] === " ") { let l = x - 1, r = x + 1; while (l >= 0 && this.g[H][l] === " ") l--; while (r < this.w && this.g[H][r] === " ") r++; if (r - l > 3) { console.log("open pit", l + 1, r - 1); x = r; continue; } const t = Math.max(top(l), top(r)); for (let i = l + 1; i < r; i++) this.rect(i, t, 1, H - t + 1, "#"); x = r; } return this; }
  /** random bumps in the underside / silhouettes are up to the art; this roughens a horizontal ceiling: hang n rocks down */
  rough(x0, x1, y, dir, seed, c = "#") { let s = seed; for (let x = x0; x <= x1; x++) { s = (s * 1103515245 + 12345) & 0x7fffffff; const d = (s >> 16) % 3; for (let k = 0; k < d; k++) if (this.get(x, y + k * dir) === " ") this.set(x, y + k * dir, c); } return this; }
  write(n, meta, comment) {
    const rows = this.g.map((r) => r.join("")), j = (o) => JSON.stringify(o);
    const src = `/* ${comment.trim()}\n\n   Made with tools/build_l${n}.mjs; that script and this map are equal, edit either (rebuilding overwrites this file). */\n(function (LS) {\n  'use strict';\n  LS.Levels = LS.Levels || [];\n  LS.Levels[${n - 1}] = {\n` +
      Object.entries(meta).map(([k, v]) => `    ${k}: ${j(v)},\n`).join("") + `    map: [\n${rows.map((r) => `      ${j(r)},`).join("\n")}\n    ],\n    ents: [\n${this.ents.map((e) => `      ${j(e)},`).join("\n")}\n    ],\n    regions: [\n${this.regions.map((e) => `      ${j(e)},`).join("\n")}\n    ],\n  };\n})(((typeof window !== 'undefined' ? window : globalThis).LS = (typeof window !== 'undefined' ? window : globalThis).LS || {}));\n`;
    const f = path.join(here, `../js/levels/level${n}.js`); fs.writeFileSync(f, src); console.log("wrote", path.relative(process.cwd(), f), this.w + "x" + this.h, "ents", this.ents.length, "buttons", rows.join("").split("o").length - 1);
  }
}
