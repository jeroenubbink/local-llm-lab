#!/usr/bin/env node
// Was every death avoidable? For each death of a bot: replay the last seconds with the Gloams moving as they did, and search (cell x time) for any way Luna could have
// survived, starting 0.8 s / 1.5 s / 2.5 s before the death, without using Flit.   node maze/tests/fairness.mjs [games=150] [kind=greedy]
import { load } from './bots.mjs'; const MW = load(), [n = 150, kind = 'greedy'] = process.argv.slice(2), LEAD = [0.8, 1.5, 2.5];
for (let garden = 0; garden < 6; garden++) {
  let deaths = 0, fair = LEAD.map(() => 0), charged = 0, first = 0; const at = {};
  for (let seed = 1; seed <= +n; seed++) {
    const S = MW.Sim.create({ garden, seed, lives: 3 }), bot = MW.Bot.create(kind, seed); let log = [], t0 = 0;
    while (S.phase !== 'clear' && S.phase !== 'over' && S.time < 400) {
      S.step(bot.think(S)); if (S.phase === 'play') { log.push({ x: S.player.x, y: S.player.y, f: S.player.flitCharges, g: S.gloams.map((g) => (['hunt', 'wander'].includes(g.mode) ? [g.x, g.y] : null)) }); if (log.length > 360) log.shift(); }
      for (const e of S.events) { if (e.t === 'go') t0 = S.time; if (e.t === 'death') { deaths++; if (log.at(-1)?.f) charged++; if (S.time - t0 < 6) first++; const k = `${Math.round(e.x)},${Math.round(e.y)}`; at[k] = (at[k] ?? 0) + 1; LEAD.forEach((L, q) => { if (escape(S, log, Math.round(L * 120))) fair[q]++; }); log = []; } } S.events.length = 0;
    }
  }
  const hot = Object.entries(at).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k}:${v}`).join(' ');
  console.log(`garden ${garden + 1}: ${deaths} deaths; avoidable without flit from ${LEAD.map((L, q) => `${L}s before: ${Math.round((100 * fair[q]) / (deaths || 1))}%`).join(', ')}; had a flit left: ${Math.round((100 * charged) / (deaths || 1))}%; within 6 s of go: ${first}; hot spots ${hot}`);
}
function escape(S, log, back) { // cells reachable at Luna's speed, never within reach of a Gloam
  const m = S.m, w = m.w; if (log.length < back + 1) back = log.length - 1; const s0 = log[log.length - 1 - back], stepT = Math.round(120 / S.cfg.luna); let cur = new Set([Math.round(s0.y) * w + ((Math.round(s0.x) + w) % w)]);
  const safe = (i, t) => { const f = log[Math.min(log.length - 1, log.length - 1 - back + t)]; const c = i % w, r = (i / w) | 0; return f.g.every((g) => !g || Math.hypot(g[0] - c, g[1] - r) > 0.75); };
  for (let t = 0; t < back + 24; t += stepT) { const nx = new Set(); for (const i of cur) { for (let d = 0; d < 4; d++) { const j = m.next[i * 4 + d]; if (j >= 0 && safe(j, t + stepT) && safe(i, t + stepT / 2 | 0)) nx.add(j); } } cur = nx; if (!cur.size) return false; } return true;
}
