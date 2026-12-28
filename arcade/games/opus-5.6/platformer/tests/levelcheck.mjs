// levelcheck.mjs [1 2 3 4] [--static] [--letters] [--write]
//   legality of the maps; then the main route, every postbox and every letter, played in the real simulation by a planner that may not get hurt;
//   blind landings, dangers seen too late, time between postboxes. --write stores the routes in js/bot.js (what ?bot=1 plays).
import fs from "node:fs"; import path from "node:path"; import { spawn } from "node:child_process"; import { fileURLToPath } from "node:url";
const args = process.argv.slice(2), levels = args.filter((a) => /^\d$/.test(a)).map(Number), flag = (f) => args.includes("--" + f), me = fileURLToPath(import.meta.url);
const { run, LS, ROUTES } = await import("../tools/runs.mjs");
const list = levels.length ? levels : [1, 2, 3, 4], HUMAN = 2.4; // a first-time player needs about this many times the planner's time
function legal(li) {
  const D = LS.Levels[li], err = []; if (!D) return ["no level"]; const w = D.map[0].length; D.map.forEach((r, i) => { if (r.length !== w) err.push(`row ${i} is ${r.length} wide, not ${w}`); });
  const count = (c) => D.map.join("").split(c).length - 1; if (count("S") !== 1) err.push("needs one S"); if (count("L") !== 3) err.push("needs three L, has " + count("L")); if (count("E") !== 1 && !D.ents.some((e) => e.type === "boss")) err.push("needs one E");
  let P; try { P = LS.Level.parse(D); } catch (e) { return [...err, e.message]; } const at = (x, y) => (P.rows[y] ?? "")[x] ?? " ", solid = (c) => "#%".includes(c);
  const S = LS.Sim.create(li), stand = new Set(["postbox", "exit", "nipper", "burr", "lever", "sign", "npc", "rod", "mill", "gate"]);
  for (const e of S.ents) { const c = at(e.cx, e.cy); if (["mover", "boss"].includes(e.type)) continue; if (solid(c) && e.type !== "prop") err.push(`${e.type} inside a wall at ${e.cx},${e.cy}`); if (stand.has(e.type) && !"#%=".includes(at(e.cx, e.cy + 1))) err.push(`${e.type} floats at ${e.cx},${e.cy}`); if (e.type === "sootling" && !"#%=".includes(at(e.cx, e.cy + 1))) err.push(`sootling without chimney at ${e.cx},${e.cy}`); }
  for (const e of S.ents) if (e.type === "prop" && !["window", "painting", "chandelier", "shop_sign", "banner", "kite", "rope", "arrow_light", "clock", "crane", "laundry", "lamp"].includes(e.kind)) { if (!"#%=".includes(at(e.cx, e.cy + 1))) err.push(`prop ${e.kind} floats at ${e.cx},${e.cy}`); if (solid(at(e.cx, e.cy))) err.push(`prop ${e.kind} in a wall at ${e.cx},${e.cy}`); }
  P.rows.forEach((r, y) => [...r].forEach((c, x) => { if (c === "^" && !solid(at(x, y + 1))) err.push(`thorns float at ${x},${y}`); })); return err;
}
if (args.length === 1 && levels.length === 1 && process.env.ONE || flag("one")) {
  const li = list[0] - 1, out = [], say = (s) => out.push(s), err = legal(li), R = ROUTES[li]; say(`LEVEL ${li + 1} ${LS.Levels[li].name}  ${LS.Levels[li].map[0].length}x${LS.Levels[li].map.length}`); say("  map: " + (err.length ? err.length + " problems\n    " + err.join("\n    ") : "legal")); const data = {}; let bad = err.length;
  if (!flag("static")) {
    const m = run(li, {}); const boxes = m.S.ents.filter((e) => e.type === "postbox"); if (!m.ok) { bad++; say("  main route FAILS: " + m.fail); }
    const cpT = m.cps.map((c, i) => [c[0], +(c[1] - (i ? m.cps[i - 1][1] : 0)).toFixed(1)]); cpT.push(["end", +(m.time - (m.cps.at(-1)?.[1] ?? 0)).toFixed(1)]);
    say(`  main route: ${m.ok ? "complete" : "stopped"} after ${m.time} s, ends in phase '${m.phase}', hearts ${m.hearts}, hurt ${m.hurts}x, buttons on the way ${m.buttons}`); say(`  postboxes reached: ${boxes.filter((e) => e.active).length}/${boxes.length}` + (boxes.every((e) => e.active) ? "" : "  MISSING " + boxes.filter((e) => !e.active).map((e) => `#${e.cp} at ${e.cx},${e.cy}`).join(" ")));
    say(`  seconds between postboxes, planner (x${HUMAN} = new player): ` + cpT.map(([c, t]) => `${c}: ${t} (${Math.round(t * HUMAN)})`).join("  ")); const g = m.gaps.filter((x) => x[2] < 0.95); say(`  jumps ${g.length}: longest ${Math.max(...g.map((x) => Math.abs(x[0])))} tiles, highest step up ${Math.max(...g.map((x) => x[1]))}`);
    say("  dangers seen late: " + (m.sight.length ? "\n    " + m.sight.join("\n    ") : "none")); say("  blind landings near a danger: " + (m.blind.length ? "\n    " + m.blind.join("\n    ") : "none")); if (m.soft.length) say("  long drops onto safe ground that comes into view late (fine): " + m.soft.map((s) => s.split(":")[0]).join("; ")); data["-1"] = { a: m.acts, e: m.end, n: m.steps, ok: m.ok };
    for (const l of R.letters) { const r = run(li, { cp: l.cp, legs: [...l.via, { letter: l.n }], flags: l.flags ?? [] }); if (!r.ok) bad++; say(`  letter ${l.n} from postbox ${l.cp}: ${r.ok ? "reached in " + r.time + " s" : "NOT REACHED " + r.fail}`); }
    if (flag("write")) for (const [cp, , L] of m.cps) { const r = run(li, { cp, legs: R.main.slice(L + (m.legs[L] ? 0 : 1)) }); data[cp] = { a: r.acts, e: r.end, n: r.steps, ok: r.ok }; say(`  bot from postbox ${cp}: ${r.ok ? r.time + " s to the end" : "stops: " + r.fail}`); }
  }
  console.log(out.join("\n")); if (process.send) process.send({ level: li + 1, bad, data }); process.exitCode = bad ? 1 : 0;
} else {
  const all = {}; let bad = 0; await Promise.all(list.map((n) => new Promise((res) => { const c = spawn("nice", ["-n", "19", process.execPath, me, String(n), "--one", ...args.filter((a) => a.startsWith("--"))], { stdio: ["ignore", "pipe", "inherit", "ipc"] }); let o = ""; c.stdout.on("data", (d) => (o += d)); c.on("message", (m) => { all[m.level] = m.data; bad += m.bad; }); c.on("close", () => { console.log(o); res(); }); })));
  if (flag("write") && !flag("static")) { const f = path.join(path.dirname(me), "../js/bot.js"); let s = fs.readFileSync(f, "utf8"); const old = JSON.parse(s.match(/\/\*ROUTES\*\/([\s\S]*?)\/\*END\*\//)[1] || "{}"); s = s.replace(/\/\*ROUTES\*\/[\s\S]*?\/\*END\*\//, () => "/*ROUTES*/" + JSON.stringify({ ...old, ...all }).replaceAll('},"', '},\n"') + "/*END*/"); fs.writeFileSync(f, s); console.log("routes written to js/bot.js"); }
  console.log(bad ? `${bad} PROBLEM(S)` : "all levels: no problems"); process.exitCode = bad ? 1 : 0;
}
