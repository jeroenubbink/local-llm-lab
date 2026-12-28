// stuck.mjs [1 2 3 4] [--v]    Can Pim ever get into a place without a way out?
//   Explores a level in the real simulation with a few dozen moves (runs, jumps, glides, drops, strokes, swats) from every place it finds, foes removed
//   (nobody should need a foe to get out). Then looks backwards from the exit: whatever cannot reach it is a trap.
//   "hurt" ways out (thorns, a pit, running out of air) are not counted as a way out, but are named.
import fs from "node:fs"; import { spawn } from "node:child_process"; import { fileURLToPath } from "node:url";
const me = fileURLToPath(import.meta.url), args = process.argv.slice(2), only = args.filter((a) => /^\d$/.test(a)).map(Number), V = args.includes("--v");
if (!process.env.ONE) {
  let bad = 0; await Promise.all((only.length ? only : [1, 2, 3, 4]).map((n) => new Promise((res) => { let o = ""; const c = spawn("nice", ["-n", "19", process.execPath, me, String(n), ...args.filter((a) => a.startsWith("--"))], { env: { ...process.env, ONE: "1" }, stdio: ["ignore", "pipe", "inherit"] }); c.stdout.on("data", (d) => (o += d)); c.on("close", (k) => { bad += k ? 1 : 0; console.log(o.trimEnd()); res(); }); })));
  console.log(bad ? `${bad} level(s) with traps` : "no traps"); process.exit(bad ? 1 : 0);
}
const { LS, inp, thin, save, load } = await import("../tools/planner.mjs"); await import("node:vm").then((vm) => vm.default.runInThisContext(fs.readFileSync(new URL("../js/bot.js", import.meta.url), "utf8")));
const li = only[0] - 1, T = 64, FOES = new Set(["nipper", "sootling", "burr", "gustling", "puffer", "eel", "rod"]), t0 = Date.now();
const S = thin(LS.Sim.create(li, { seed: 3 })); S.ents = S.ents.filter((e) => !FOES.has(e.type) && e.type !== "letter"); S.noHitstop = true; const h = S.hero; const flagsOf = () => Object.keys(S.flags).filter((f) => S.flags[f]).sort().join("+");
let hurt = false, over = false, on = null; S.emit = (t) => { if (t === "hurt") hurt = true; if (t === "bounce") on = "?"; }; // on: the awning or net Pim just bounced off
const done = () => S.phase === "exit" || (S.boss && S.boss.active);
const step = (mx, my, a, pr) => { S.step(inp({ moveX: mx, moveY: my, left: mx < 0, right: mx > 0, up: my < 0, down: my > 0, a }, pr ?? [])); h.hearts = 4; if (on === "?") { const e = S.surfs.find((q) => q.squish === 1 && Math.abs(q.hitX - h.x) < 12); on = e ? e.uid + (h.x < e.x ? "l" : "r") : null; } if (done()) over = true; };
const key = () => { const r = h.ride && h.ride.type === "mover" ? "m" + h.ride.uid + ":" + Math.floor(h.ride.x / 96) + "," + Math.floor(h.ride.y / 96) + (h.ride.dirn ?? "") : ""; return (on ? "a" + on : h.inWater ? "w" + Math.floor(h.x / 64) + "," + Math.floor((h.y - 20) / 64) : "g" + Math.floor(h.x / 32) + "," + Math.round(h.y / 64)) + "|" + r + "|" + S.swap + "|" + flagsOf(); };
const rest = () => { for (let i = 0; i < 700 && !over; i++) { if (S.phase === "play" && (on || (h.onGround && Math.abs(h.vx) < 5) || (h.inWater && i > 8))) return true; step(0, 0, false); } return over; };
const air = () => S.phase === "play" && !h.onGround && !h.inWater && !on;
/* every move starts at rest and ends when Pim lands, or after a while */
const moves = [];
for (const d of [1, -1]) {
  for (const n of [8, 22, 60]) moves.push(["walk", () => { for (let i = 0; i < n && !over; i++) step(d, 0, false); }]);
  for (const hold of [8, 22, 400]) moves.push(["jump", () => { step(d, 0, true, ["a"]); for (let i = 1; i < 700 && air() && !over; i++) step(d, 0, i < hold && !(hold === 22 && h.vy > 0)); }]);
  moves.push(["edge", () => { let i = 0; for (; i < 90 && h.onGround && !over && LS.Phys.groundUnder(S, h.x + d * 30, h.y, 8); i++) { const x = h.x; step(d, 0, false); if (i > 4 && Math.abs(h.x - x) < 0.01) break; } step(d, 0, true, ["a"]); for (i = 0; i < 700 && air() && !over; i++) step(d, 0, true); }]);
  moves.push(["back+run", () => { for (let i = 0; i < 45 && h.onGround && LS.Phys.groundUnder(S, h.x - d * 30, h.y, 8); i++) step(-d, 0, false); for (let i = 0; i < 34 && h.onGround && LS.Phys.groundUnder(S, h.x + d * 30, h.y, 8); i++) step(d, 0, false); step(d, 0, true, ["a"]); for (let i = 0; i < 700 && air() && !over; i++) step(d, 0, h.vy < 0 || i > 60); }]);
  for (const wait of [16, 34, 48, 64]) moves.push(["up, then over", () => { step(0, 0, true, ["a"]); for (let i = 0; i < 700 && air() && !over; i++) step(i < wait ? 0 : d, 0, true); }]);
  moves.push(["hug wall", () => { step(d, 0, true, ["a"]); for (let i = 0; i < 700 && air() && !over; i++) step(h.y > h.baseY - 40 && i < 12 ? 0 : d, 0, h.vy < 0); }]);
  moves.push(["turn", () => { step(d, 0, true, ["a"]); for (let i = 0; i < 700 && air() && !over; i++) step(i < 30 ? d : -d, 0, true); }]);
  moves.push(["stop", () => { step(d, 0, true, ["a"]); for (let i = 0; i < 700 && air() && !over; i++) step(i < 26 ? d : 0, 0, i < 50); }]);
  for (const g of [70, 150, 260, 420]) moves.push(["glide up, then over", () => { step(0, 0, true, ["a"]); for (let i = 0; i < 40 && air() && !over; i++) step(0, 0, true); if (!air()) return; step(0, 0, false); step(0, 0, true, ["a"]); for (let i = 0; i < 1100 && air() && !over; i++) step(i < g ? 0 : d, 0, true); }]);
  for (const g of [20, 90]) moves.push(["over, then glide", () => { step(d, 0, true, ["a"]); for (let i = 0; i < 700 && air() && !over; i++) { if (i === g) step(d, 0, false); else if (i === g + 1) step(d, 0, true, ["a"]); else step(d, 0, true); } }]);
  moves.push(["walk off, glide", () => { let i = 0; for (; i < 90 && h.onGround && !over; i++) step(d, 0, false); if (air()) { step(d, 0, true, ["a"]); step(d, 0, false); step(d, 0, true, ["a"]); } for (i = 0; i < 900 && air() && !over; i++) step(d, 0, true); }]);
  moves.push(["walk off, glide back", () => { let i = 0; for (; i < 90 && h.onGround && !over; i++) step(d, 0, false); if (air()) { step(d, 0, false); step(d, 0, true, ["a"]); step(d, 0, false); step(d, 0, true, ["a"]); } for (i = 0; i < 900 && air() && !over; i++) step(i < 20 ? d : -d, 0, true); }]);
  moves.push(["swat", () => { step(d, 0, false, ["x"]); for (let i = 0; i < 30; i++) step(0, 0, false); }]);
  moves.push(["jump+swat", () => { step(d, 0, true, ["a"]); for (let i = 0; i < 700 && air() && !over; i++) step(i < 20 ? d : 0, 0, true, i === 18 ? ["x"] : []); }]);
}
moves.push(["drop", () => { step(0, 1, true, ["a"]); for (let i = 0; i < 700 && air() && !over; i++) step(0, 0, false); }]);
moves.push(["jump straight", () => { step(0, 0, true, ["a"]); for (let i = 0; i < 700 && air() && !over; i++) step(0, 0, true); }]);
moves.push(["wait", () => { for (let i = 0; i < 60 && !over; i++) step(0, 0, false); }], ["wait long", () => { for (let i = 0; i < 190 && !over; i++) step(0, 0, false); }]);
const wet = []; for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { wet.push(["swim", () => { for (let i = 0; i < 24 && h.inWater && !over; i++) step(x, y, false); }]); wet.push(["stroke", () => { for (let i = 0; i < 60 && !over && (h.inWater || i < 30); i++) step(x, y, true, i % 45 === 0 ? ["a"] : []); }]); }
for (const x of [1, -1]) { for (const n of [8, 400]) wet.push(["jump out", () => { step(0, 0, true, ["a"]); for (let i = 0; i < 500 && (air() || i < 10) && !over; i++) step(x, 0, i < n); }]); for (const n of [30, 45]) wet.push(["jump out up, then over", () => { step(0, 0, true, ["a"]); for (let i = 0; i < 500 && (air() || i < 10) && !over; i++) step(i < n ? 0 : x, 0, true); }]); wet.push(["swat", () => { step(x, 0, false, ["x"]); for (let i = 0; i < 24; i++) step(0, 0, false); }]); }

const nodes = new Map(), queue = []; const add = (from, name) => { const k = over ? "EXIT" : key(); let n = nodes.get(k); if (!n) { n = { k, x: h.x / T, y: h.y / T, back: [], hurtBack: [], from: from?.k, by: name, water: h.inWater, out: 0 }; nodes.set(k, n); if (!over) { n.m = save(S); queue.push(n); } } if (from && from !== n) { (hurt ? n.hurtBack : n.back).push(from); } return n; };
rest(); add(null, "start"); let runs = 0; const root = save(S), route = new Set();
{ const B = LS.Sim.create(li, { seed: 7 }), bot = LS.Bot.create(B), b = B.hero; let last = ""; for (let i = 0; i < 120 * 400 && B.phase !== "exit" && !(B.boss && B.boss.active); i++) { B.step(bot.think(B)); if (!b.onGround || b.ride || i % 5) continue; load(S, root); Object.assign(S.flags, B.flags); S.swap = B.swap; h.x = h.px = b.x; h.y = h.py = b.y; h.vx = h.vy = 0; h.onGround = true; on = null; over = hurt = false; if (!rest() || on) continue; const k = key(); if (k === last) continue; last = k; const n = add(null, "bot's route"); route.add(n.k); } if (route.size && !nodes.has("EXIT")) nodes.set("EXIT", { k: "EXIT", x: 0, y: 0, back: [], hurtBack: [], out: 0 }); for (const k of route) nodes.get("EXIT").back.push(nodes.get(k)); }
const expand = (n, list) => { for (const [name, f] of list) { load(S, n.m); hurt = over = false; on = null; h.air = 1; h.inv = 0; f(); if (!over) { h.air = 1; if (!rest()) continue; } runs++; add(n, name); } };
for (let i = 0; i < queue.length; i++) { expand(queue[i], queue[i].water ? wet : moves); if (V && i % 500 === 0) console.error(`level ${li + 1}: ${i}/${queue.length} places, ${((Date.now() - t0) / 1000) | 0} s`); }
const good = () => { const ok = new Set(), q = [nodes.get("EXIT")].filter(Boolean); q.forEach((n) => ok.add(n)); while (q.length) for (const b of q.pop().back) if (!ok.has(b)) { ok.add(b); q.push(b); } return ok; };
// second look at the suspects: long random play from each of them, so a clumsy list of moves does not cry wolf
let ok = good(); let a = 7; const rnd = () => ((a = (a * 1664525 + 1013904223) >>> 0) / 4294967296);
const sus = () => [...nodes.values()].filter((n) => !ok.has(n) && n.k !== "EXIT"); let left = sus(); const first = left.length;
for (const n of left) { if (ok.has(n)) continue; for (let r = 0; r < 30 && !ok.has(n); r++) { load(S, n.m); hurt = over = false; on = null; h.inv = 0; let mx = 0, my = 0, A = false, hold = 0; for (let i = 0; i < 1400 && !hurt && !over; i++) { const pr = []; if (hold-- <= 0) { hold = 5 + rnd() * 60; mx = [-1, 0, 1, 1, -1][(rnd() * 5) | 0]; my = n.water ? [-1, 0, 1][(rnd() * 3) | 0] : rnd() < 0.05 ? 1 : 0; const w = rnd() < 0.75; if (w && (!A || rnd() < 0.5)) pr.push("a"); A = w; if (rnd() < 0.1) pr.push("x"); } step(mx, my, A, pr); h.air = 1; if (on || ((h.onGround || h.inWater) && i % 6 === 0)) { const g = over ? nodes.get("EXIT") : nodes.get(key()); if (g && ok.has(g)) { g.back.push(n); ok = good(); break; } on = null; } } if (over && !hurt) { nodes.get("EXIT")?.back.push(n); ok = good(); } } }
left = sus();
// neighbours belong together
const groups = []; for (const n of left) { const hit = groups.filter((g) => g.some((m) => Math.abs(m.x - n.x) <= 2.1 && Math.abs(m.y - n.y) <= 4)); const g = [n, ...hit.flat()]; hit.forEach((x) => groups.splice(groups.indexOf(x), 1)); groups.push(g); }
console.log(`LEVEL ${li + 1} ${LS.Levels[li].name}: ${nodes.size} places, ${runs} moves, exit ${nodes.has("EXIT") ? "reached" : "NOT REACHED"}, ${first} suspects, ${left.length} without a way out (${((Date.now() - t0) / 1000) | 0} s)`);
for (const g of groups) { const xs = g.map((n) => n.x), ys = g.map((n) => n.y), inn = new Set(g), door = g.flatMap((n) => [...n.back, ...n.hurtBack].filter((b) => !inn.has(b)).map((b) => `${b.x.toFixed(1)},${b.y.toFixed(1)} (${n.by})`)); const hurts = [...nodes.values()].some((m) => ok.has(m) && m.hurtBack.some((b) => inn.has(b)));
  console.log(`  TRAP x ${Math.min(...xs).toFixed(1)}..${Math.max(...xs).toFixed(1)}  floor y ${Math.min(...ys).toFixed(1)}..${Math.max(...ys).toFixed(1)}${g[0].water ? " (water)" : ""}  ${g.length} places, state ${[...new Set(g.map((n) => n.k.split("|").slice(2).join("|")))].slice(0, 6).join(" ")}; ${hurts ? "only out by getting hurt" : "NO WAY OUT"}; got in from ${[...new Set(door)].slice(0, 4).join("; ")}`); }
process.exit(left.length ? 1 : 0);
