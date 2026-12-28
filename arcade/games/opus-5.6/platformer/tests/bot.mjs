// bot.mjs [levels]: the demo player of js/bot.js, through the plain simulation, exactly as the page runs it. Every level must end in 'exit'.
import fs from "node:fs"; import vm from "node:vm"; import path from "node:path"; import { fileURLToPath } from "node:url"; import { LS } from "./load.mjs";
const f = path.join(path.dirname(fileURLToPath(import.meta.url)), "../js/bot.js"); vm.runInThisContext(fs.readFileSync(f, "utf8"), { filename: f });
const list = process.argv.slice(2).map(Number); let bad = 0;
for (const n of list.length ? list : [1, 2, 3, 4]) for (const cp of Object.keys(LS.BotRoutes[n] || { "-1": 0 }).map(Number).sort((a, b) => a - b)) {
  const S = LS.Sim.create(n - 1, { checkpoint: cp, seed: 1 + n * 7 + cp }), b = LS.Bot.create(S); let t = 0, hurts = 0, lost = false; while (S.phase !== "exit" && t < 120 * 400) { const i = b.think(S); if (!i && S.phase === "play") { lost = true; break; } S.step(i || undefined); t++; for (const e of S.events.splice(0)) if (e.t === "hurt") hurts++; }
  const ok = S.phase === "exit", part = !LS.BotRoutes[n]?.[cp]?.ok; if (!ok && !part) bad++; console.log(`level ${n} from ${cp < 0 ? "the start" : "postbox " + cp}: ${ok ? "finished" : lost ? "route ends" : "not finished"} after ${(t / 120).toFixed(1)} s, hurt ${hurts}x, knocked out ${S.deaths}x, letters ${S.letters.filter(Boolean).length}${part && !ok ? "  (known partial route)" : ""}`);
}
console.log(bad ? bad + " FAILED" : "all runs finished"); process.exitCode = bad ? 1 : 0;
