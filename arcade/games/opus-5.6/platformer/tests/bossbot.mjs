// A scripted player for the boss: plays each phase the way the fight wants to teach it. Used by sim.test.mjs; run directly for a report.
import { LS, inp } from './load.mjs';
export function bossBot(S, m = {}, lead = 0) { // lead: seconds a slow player looks ahead to make up for slow hands
  const B = S.boss, H = S.hero, h = lead ? new Proxy(H, { get: (o, k) => (k === 'x' ? o.x + o.vx * lead * 0.85 : k === 'y' && !o.onGround ? o.y + o.vy * lead * 0.6 : o[k]) }) : H, held = {}, pr = []; m.a ??= 0; m.t = (m.t || 0) + 1;
  const goTo = (x, tol = 12) => { if (Math.abs(x - h.x) > tol) held[x > h.x ? 'right' : 'left'] = 1; return Math.abs(x - h.x) <= tol; };
  const jump = (hold = 40) => { if (h.onGround && !(m.a > 0)) { pr.push('a'); m.a = hold; } };
  if (B.phase === 1) {
    const s0 = S.ents.filter((e) => e.type === 'seed' && !e.dead && e.state !== 'back').sort((a, b) => Math.hypot(a.x - h.x, a.y - h.y) - Math.hypot(b.x - h.x, b.y - h.y))[0];
    if (s0) { const s = lead && s0.state === 'fly' ? { x: s0.x + s0.vx * lead, y: Math.min(B.floor - 30, s0.y + s0.vy * lead + 280 * lead * lead) } : s0, d = Math.hypot(s.x - h.x, s.y - (h.y - 40)); const tx = s.x + (h.x < s.x ? -74 : 74); if (d < 128) { held[s.x > h.x ? 'right' : 'left'] = 1; if (h.swatCd <= 0) pr.push('x'); } else goTo(tx, 20); } else goTo(B.x - 180, 40);
  } else if (B.phase === 2) {
    const p = B.cur; if (!p || p.state === 'back' || p.state === 'rest') goTo(clampX(B, h.x < B.x ? B.x - 330 : B.x + 330), 30);
    else if (p.state === 'aim' || p.state === 'slam') { const side = (m.side = m.pawT === p.tx ? m.side : h.x < p.tx ? -1 : 1), tx = p.tx + side * 190; m.pawT = p.tx; if (Math.abs(h.x - p.tx) < 140) goTo(tx < B.left + 30 || tx > B.right - 30 ? p.tx - side * 190 : tx, 8); }
    else if (p.state === 'stuck') { const top = B.floor - p.h; if (h.onGround) { if (Math.abs(h.x - p.x) < 260) { held[p.x > h.x ? 'right' : 'left'] = 1; jump(60); } else goTo(p.x, 10); } else if (h.y > B.crownY + 100 && h.bounceT > 1) { goTo(p.x, 14); } else goTo(B.headX, 20); if (h.bounceT < 1 && h.bounceKind === 'paw') { goTo(B.headX, 16); m.a = Math.max(m.a, 4); } void top; }
  } else if (B.phase === 3) {
    const bolt = B.bolts.find((b) => !b.done && Math.abs(b.x - h.x) < 110);
    if (bolt) { let s = (bolt.dodge ??= h.x < bolt.x || bolt.x > B.right - 200 ? -1 : 1); if (bolt.x < B.left + 200) s = 1; goTo(clampX(B, bolt.x + s * 170), 10); }
    else if (B.state === 'inhale' || B.state === 'gather') { if (h.onGround) { if (goTo(B.x - 130, 50) && B.state === 'inhale') jump(30); } else { goTo(B.bell.x - 40, 30); if (h.umbOn) { m.a = Math.max(m.a, 60); } else if (h.vy > -300 && !(m.a > 0)) { pr.push('a'); m.a = 500; } } if (B.glow > 0.4 && Math.abs(B.bell.x - h.x) < 130 && Math.abs(B.bell.y - (h.y - 40)) < 100) { held[B.bell.x > h.x ? 'right' : 'left'] = 1; if (h.swatCd <= 0) pr.push('x'); } }
    else goTo(B.x - 130, 40);
  } else if (B.phase === 4) { if (goTo(B.x + 20, 60) && B.near && m.t % 60 === 0) pr.push('a'); }
  else if (B.phase === 5) { if (m.t % 60 === 0) pr.push('a'); }
  else held.right = B.active ? 0 : 1;
  if (m.a > 0) { held.a = 1; m.a--; }
  return inp(held, pr);
}
const clampX = (B, x) => Math.max(B.left + 40, Math.min(B.right - 40, x));
export function fight(level, opt = {}, limit = 240) {
  const probe = LS.Sim.create(level), S = LS.Sim.create(level, { checkpoint: probe.level.checkpoints.length - 1, seed: opt.seed || 1, bossPhase: opt.phase }), m = {}, log = [], per = {}; let hurts = 0, t = 0, last = -1;
  while (S.phase !== 'exit' && t < limit * 120) { S.step(bossBot(S, m)); t++; for (const e of S.events.splice(0)) { if (e.t === 'hurt') { hurts++; per[S.boss.phase] = (per[S.boss.phase] || 0) + 1; } if (/^boss(Start|Phase|Hit|Lamp|Calm|Letter|End|Done)$/.test(e.t)) log.push(`${(t / 120).toFixed(1)}s ${e.t}${e.phase ? e.phase : ''}${e.n ? ' #' + e.n : ''}`); } if (S.boss.phase !== last) last = S.boss.phase; if (opt.trace) opt.trace(S, t); }
  return { won: S.phase === 'exit', time: t / 120, hurts, per, deaths: S.deaths, log, S };
}
if (process.argv[1]?.endsWith('bossbot.mjs')) for (let s = 1; s <= 6; s++) { const r = fight(3, { seed: s }); console.log(s, r.won ? 'WON' : 'lost', r.time.toFixed(0) + 's', 'hurts', r.hurts, JSON.stringify(r.per), 'deaths', r.deaths); if (s === 1) console.log('  ' + r.log.join(' | ')); }
