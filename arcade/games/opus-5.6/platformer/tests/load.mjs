// Loads the pure game files in node: `import { LS, inp, run, mini } from './load.mjs'`. Missing optional files are skipped.
import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm'; import { fileURLToPath } from 'node:url';
const js = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'js');
const files = ['sim/level.js', 'levels/test.js', 'levels/level1.js', 'levels/level2.js', 'levels/level3.js', 'levels/level4.js', 'sim/physics.js', 'sim/hero.js', 'sim/ents.js', 'sim/boss.js', 'sim/camera.js', 'sim/sim.js'];
for (const f of files) { const p = path.join(js, f); if (fs.existsSync(p)) vm.runInThisContext(fs.readFileSync(p, 'utf8'), { filename: p }); }
export const LS = globalThis.LS;
/** Input snapshot: inp({ right:1, a:1 }, ['a']) = held right + a, with a pressed this step. */
export function inp(held = {}, pressed = [], released = []) {
  const o = { pressed: Object.fromEntries(pressed.map((k) => [k, true])), released: Object.fromEntries(released.map((k) => [k, true])), left: !!held.left, right: !!held.right, up: !!held.up, down: !!held.down, a: !!held.a, b: false, x: !!held.x, y: false };
  o.moveX = held.moveX ?? (o.right ? 1 : 0) - (o.left ? 1 : 0); o.moveY = held.moveY ?? (o.down ? 1 : 0) - (o.up ? 1 : 0); return o;
}
/** run(S, seconds, held, pressedFirst): steps with the same held keys; presses only on the first step. */
export function run(S, sec, held = {}, pressed = [], each) { const n = Math.round(sec * 120); for (let i = 0; i < n; i++) { S.step(inp(held, i === 0 ? pressed : [])); each?.(S, i); } return S; }
/** A little level from text rows. */
export const mini = (map, extra = {}) => ({ id: 'mini', name: 'mini', theme: 'harbour', par: 60, map, ents: [], regions: [], ...extra });
