// Plans real inputs through the real simulation: weighted A* over short macro inputs, leg by leg along way points.
// A leg goal: {x,y[,r]} (tile cell, standing unless air:true) | {bell:[x,y]} | {flag:'m1'} | {letter:n} | {exit:true}; options: timed (moving platforms, lightning), near (search corridor)
import { LS, inp } from "../tests/load.mjs";
const T = 64, SKIP = new Set(["prop", "sign", "npc", "button", "tea"]);
export function thin(S) { S.ents = S.ents.filter((e) => !SKIP.has(e.type)); return S; } // the planner's copy of the world: nothing that cannot matter
const cp = (v) => (v instanceof Set ? new Set(v) : v instanceof Uint8Array ? v.slice() : v && typeof v === "object" ? null : v);
const PRIM = (o) => { const r = {}; for (const k in o) { const v = o[k]; if (v === null || typeof v !== "object") { if (typeof v !== "function") r[k] = v; } else if (v instanceof Set) r[k] = new Set(v); } return r; };
export function save(S) {
  return { s: PRIM(S), hero: PRIM(S.hero), ride: S.hero.ride, ents: S.ents.map(PRIM), cam: PRIM(S.cam), dyn: S.dyn.slice(), flags: { ...S.flags }, letters: S.letters.slice(), safe: S.safe && { ...S.safe }, surfs: S.surfs.slice(), carry: S.carry && JSON.parse(JSON.stringify(S.carry)), env: { ...S.env } };
}
export function load(S, m) {
  Object.assign(S, m.s); S.ghost = new Set(m.s.ghost); const ss = S.hero.swatSet; void ss; Object.assign(S.hero, m.hero); if (m.hero.swatSet) S.hero.swatSet = new Set(m.hero.swatSet); S.hero.ride = m.ride; S.hero.wind = null;
  m.ents.forEach((e, i) => Object.assign(S.ents[i], e)); Object.assign(S.cam, m.cam); S.dyn.set(m.dyn); S.flags = { ...m.flags }; S.letters = m.letters.slice(); S.safe = m.safe && { ...m.safe }; S.surfs = m.surfs.slice(); S.carry = m.carry && JSON.parse(JSON.stringify(m.carry)); S.env = { ...m.env }; S.events.length = 0; S.result = null; S.swatBox = null;
}
// distance to the goal cell through everything that is not wall, in seconds of travel; swap tiles count as open, gates as wall unless open
function field(S, gx, gy) {
  const L = S.level, W = L.w, H = L.h, d = new Float32Array(W * H).fill(1e9), q = [[gx, gy]]; d[gy * W + gx] = 0; const bl = (x, y) => { const c = L.cells[y * W + x]; return c === "#" || c === "%" || S.dyn[y * W + x] === 1; };
  for (let i = 0; i < q.length; i++) { const [x, y] = q[i], c = d[y * W + x]; for (const [dx, dy, k] of [[1, 0, 1], [-1, 0, 1], [0, 1, 1.35], [0, -1, 0.8], [1, 1, 1.6], [-1, 1, 1.6], [1, -1, 1.3], [-1, -1, 1.3]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H || bl(nx, ny)) continue; if (dx && dy && (bl(x, ny) || bl(nx, y))) continue; const n = ny * W + nx; if (c + k < d[n] - 1e-3) { d[n] = c + k; q.push([nx, ny]); } } }
  return (x, y) => { const cx = Math.max(0, Math.min(W - 1, Math.floor(x / T))), cy = Math.max(0, Math.min(H - 1, Math.floor((y - 20) / T))); return d[cy * W + cx]; };
}
class Heap { constructor() { this.a = []; } push(k, v) { const a = this.a; a.push([k, v]); let i = a.length - 1; while (i) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } } pop() { const a = this.a, r = a[0], l = a.pop(); if (a.length) { a[0] = l; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= a.length) break; if (c + 1 < a.length && a[c + 1][0] < a[c][0]) c++; if (a[i][0] <= a[c][0]) break; [a[i], a[c]] = [a[c], a[i]]; i = c; } } return r?.[1]; } get n() { return this.a.length; } }
const target = (S, g) => { S = S.all ? { ents: S.all } : S; if (g.ride) return g.ride.map(Math.floor); if (g.board) return g.board; if (g.bell) return g.bell; if (g.flag) { const e = S.ents.find((e) => e.type === "lever" && e.opens.includes(g.flag)); return [e.cx, e.cy]; } if (g.letter !== undefined) { const e = S.ents.find((e) => e.type === "letter" && e.li === g.letter); return [e.cx, e.cy]; } if (g.exit) { const e = S.ents.find((e) => e.type === "exit"); return [e.cx, e.cy]; } return [Math.floor(g.x), Math.floor(g.y)]; };
export function reached(S, g, st) {
  const h = S.hero; if (g.board) return !!h.ride && h.ride.type === "mover"; if (g.bell) return S.ringCount > st.rings; if (g.flag) return !!S.flags[g.flag]; if (g.letter !== undefined) return S.letters[g.letter]; if (g.exit) return S.phase === "exit";
  const r = (g.r ?? 1.2) * T, dx = Math.abs(h.x - (g.x + 0.5) * T), dy = Math.abs(h.y - (g.y + 1) * T); return dx < r && (g.air ? dy < r : dy < 14 && (h.onGround || (h.inWater && dy < r))) && (!g.dry || h.onGround);
}
/** Plan one leg. Returns {ok, inputs:[[steps, {held}, pressed[]]...], nodes, time} and leaves S in the final state. */
export function plan(S, g, { max = 60000, W = 2.2, allowHurt = false } = {}) {
  if (g.ride) { const h = S.hero, t0 = S.time; for (let i = 0; i < 2600; i++) { if (h.ride && Math.abs(h.ride.x / T - g.ride[0]) < (g.r ?? 0.6) && Math.abs(h.ride.y / T - g.ride[1]) < (g.r ?? 0.6)) return { ok: true, acts: [[i, 0, 0, 0, 0]], nodes: 0, time: S.time - t0 }; S.step(inp({}, [])); } return { ok: false, nodes: 0, gave: "ride never came there" }; }
  if ((g.board || g.timed) && !g.inner) { // moving things: stand still for a while first, then a short plan; the first wait that works wins
    const m0 = save(S); let nodes = 0; for (let w = 0; w < 1500; w += 20) { load(S, m0); let i = 0; for (; i < w && S.phase === "play"; i++) S.step(inp({}, [])); if (S.phase !== "play" || S.hero.hearts < m0.hero.hearts) continue; const r = plan(S, { ...g, inner: true }, { max: 260 + w, W, allowHurt }); nodes += r.nodes; if (r.ok) { if (w) r.acts.unshift([w, 0, 0, 0, 0]); r.nodes = nodes; r.time += w / 120; return r; } }
    load(S, m0); return { ok: false, nodes, gave: "no wait worked" };
  }
  const mv = g.board && S.ents.filter((e) => e.type === "mover").sort((p, q) => Math.hypot(p.sx / T - g.board[0], p.sy / T - g.board[1]) - Math.hypot(q.sx / T - g.board[0], q.sy / T - g.board[1]))[0];
  const [gx, gy] = target(S, g), f = field(S, gx, gy); if (!S.ringHook) { const r = S.ring; S.ringCount = 0; S.ring = (e) => { S.ringCount++; r(e); }; S.ringHook = true; }
  const W0 = W, st = { rings: S.ringCount }, h = S.hero, root = { m: save(S), a: false, g: 0, par: null, act: null }, open = new Heap(), seen = new Map(); let nodes = 0; const hearts0 = h.hearts, t0 = S.time;
  const hOf = () => (mv ? Math.hypot(h.x - mv.x, h.y - mv.y) / T : f(h.x, h.y)) / 7.5; open.push(hOf() * W0, root); let best = null, bestH = 1e9;
  while (open.n && nodes < max) {
    const n = open.pop(); nodes++; load(S, n.m); n.m0 = n.m; const water = h.inWater, acts = [];
    if (water) { for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1], [0, 0]]) { acts.push([14, x, y, 0, 0]); if (h.strokeCd < 0.05 || (y <= 0)) acts.push([14, x, y, 1, 0]); } }
    else {
      const fine = !h.onGround || h.ride; const d = fine ? 9 : 14; for (const x of [1, -1, 0]) { acts.push([d, x, 0, n.a ? 2 : 0, 0]); acts.push([d, x, 0, n.a ? 0 : 1, 0]); if (n.a && !h.onGround && h.vy > -200) acts.push([d, x, 0, 1, 0]); }
      if (h.ride && h.ride.type === "mover") acts.push([48, 0, 0, 0, 0]); 
      if (h.onGround && !h.ride && LS.Phys.groundUnder(S, h.x, h.y, h.w) === "oneway") acts.push([14, 0, 1, 1, 0]);
    }
    const sw = S.ents.some((e) => !e.dead && ["bell", "lever", "nipper", "burr", "gustling", "sootling", "puffer", "eel"].includes(e.type) && Math.abs(e.x - h.x) < 170 && Math.abs(e.y - h.y) < 170); if (sw && h.swatCd <= 0.02) for (const x of [1, -1]) { acts.push([10, x, 0, n.a ? 2 : 0, 1]); if (!water) acts.push([10, x, 0, n.a ? 0 : 1, 1]); }
    let first = true;
    for (const [steps, mx, my, a, x] of acts) {
      if (!first) load(S, n.m); first = false; let bad = false; const held = { moveX: mx, moveY: my, left: mx < 0, right: mx > 0, down: my > 0, up: my < 0, a: a > 0 };
      for (let i = 0; i < steps; i++) { const pr = i === 0 ? [...(a === 1 ? ["a"] : []), ...(x ? ["x"] : [])] : []; S.step(inp(held, pr)); if (reached(S, g, st)) { const c = { a: a > 0, g: S.time - t0, par: n, act: [i + 1, mx, my, a, x] }; const out = []; let k = c; while (k.act) { out.push(k.act); k = k.par; } out.reverse(); return { ok: true, acts: out, nodes, time: S.time - t0 }; } if (S.phase !== "play" || (!allowHurt && h.hearts < hearts0)) { bad = true; break; } }
      if (bad) continue; const hh = hOf(); if (hh > 1e8 / 7.5) continue; if (hh < bestH) { bestH = hh; best = [+(h.x / T).toFixed(1), +(h.y / T).toFixed(1)]; }
      const q = water ? 24 : 20, key = [(h.x / q) | 0, (h.y / q) | 0, Math.round(h.vx / 130), Math.round(h.vy / 170), a > 0 ? 1 : 0, h.umbOn ? 1 : 0, S.swap, h.jumping ? 1 : 0, h.coyote > 0.03 ? 1 : 0, S.ringCount, h.ride && h.ride.type === "mover" ? "r" + h.ride.uid + ((h.x - h.ride.x) / 24 | 0) + "," + ((h.ride.k * 12) | 0) + h.ride.dirn : mv ? ((S.time * 4) | 0) : 0].join(); const gg = S.time - t0; if (seen.has(key) && seen.get(key) <= gg + 1e-6) continue; seen.set(key, gg);
      open.push(gg + hh * W0, { m: save(S), a: a > 0, g: gg, par: n, act: [steps, mx, my, a, x] });
    }
    n.m = null;
  }
  return { ok: false, nodes, best, bestH, gave: open.n ? "node limit" : "exhausted" };
}
/* The authoritative world R (everything in it) and a light working copy W that only holds what is close to this leg: 5 to 10 times faster to search. */
export function twin(R) { const W = LS.Sim.create(R.index, { checkpoint: R.checkpoint }); W.noHitstop = R.noHitstop; W.all = W.ents.filter((e) => !SKIP.has(e.type)); return W; }
export function sync(W, R, g) {
  W.ents = W.all; const byUid = new Map(R.ents.map((e) => [e.uid, e])), h = R.hero, [gx, gy] = target(W, g), hx = h.x / T, hy = h.y / T, x0 = Math.min(gx, hx) - 17, x1 = Math.max(gx, hx) + 17, y0 = Math.min(gy, hy) - 13, y1 = Math.max(gy, hy) + 13;
  W.all.forEach((e) => { const o = byUid.get(e.uid); if (o) Object.assign(e, PRIM(o)); });
  const inBox = (x, y) => x > x0 && x < x1 && y > y0 && y < y1;
  W.ents = W.all.filter((e) => inBox(e.x / T, e.y / T) || inBox(e.sx / T, e.sy / T) || (e.path && e.path.some(([x, y]) => inBox(x / T, y / T))));
  const m = save(R); m.ents = []; m.surfs = []; m.ride = h.ride ? W.all.find((e) => e.uid === h.ride.uid) : null; load(W, m); if (W.checkpoint === undefined) W.checkpoint = -1;
}
export function replay(R, acts, each) { for (const [n, mx, my, a, x] of acts) for (let i = 0; i < n; i++) { const pr = i === 0 ? [...(a === 1 ? ["a"] : []), ...(x ? ["x"] : [])] : []; R.step(inp({ moveX: mx, moveY: my, left: mx < 0, right: mx > 0, up: my < 0, down: my > 0, a: a > 0 }, pr)); each?.(R); } }
/** Plan a leg on the copy, play it on the real world, report whether they agree. */
export function leg(R, W, g, opt, each) { sync(W, R, g); const t = Date.now(), r = plan(W, g, opt); r.ms = Date.now() - t; if (!r.ok) return r; replay(R, r.acts, each); r.drift = Math.hypot(R.hero.x - W.hero.x, R.hero.y - W.hero.y); if (r.drift > 1) { r.ok = false; r.gave = "real world differs by " + r.drift.toFixed(1); } return r; }
export { LS, inp };
