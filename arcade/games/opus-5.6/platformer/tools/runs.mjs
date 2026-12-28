// One planned run through a level in the real simulation, with everything a fairness report needs.
import { LS, inp, leg, twin } from "./planner.mjs"; import { ROUTES } from "./routes.mjs";
const T = 64;
const CODES = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$";
export const encode = (acts) => { const m = []; for (const [n, x, y, a, s] of acts) { const p = m.at(-1); if (p && !s && a !== 1 && p[1] === x && p[2] === y && (a > 0) === (p[3] > 0)) p[0] += n; else m.push([n, x, y, a, s]); } return m.map(([n, x, y, a, s]) => n + CODES[x + 1 + 3 * (y + 1) + 9 * (a > 1 ? 2 : a) + 27 * s]).join(""); };
/** dangers with a place: thorn groups, foes, lightning rods */
function dangers(S) {
  const L = S.level, out = [], seen = new Set(), hz = "^v<>"; for (let r = 0; r < L.h; r++) for (let c = 0; c < L.w; c++) { if (!hz.includes(L.cells[r * L.w + c]) || seen.has(r * L.w + c)) continue; let e = c; while (hz.includes(L.cells[r * L.w + e]) && e < L.w) seen.add(r * L.w + e++); out.push({ kind: "thorns", x0: c * T, x1: e * T, y0: r * T, y1: r * T + T }); }
  for (const e of S.ents) if (["nipper", "sootling", "burr", "gustling", "puffer", "eel", "rod"].includes(e.type)) out.push({ kind: e.type, e }); return out;
}
const boxOf = (d) => (d.e ? { x0: d.e.x - 26, x1: d.e.x + 26, y0: d.e.y - 40, y1: d.e.y + 10 } : d);
/** cp: postbox to start from; legs: way points. Returns the acts, times, and the fairness notes. */
export function run(li, { cp = -1, legs = ROUTES[li].main, flags = [], verbose = false, max = 30000 } = {}) {
  const S = LS.Sim.create(li, { checkpoint: cp, seed: 7 }); flags.forEach((f) => (S.flags[f] = true)); const W = twin(S); flags.forEach((f) => (W.flags[f] = true));
  const D = dangers(S), h = S.hero, rep = { level: li + 1, cp, legs: [], cps: [], sight: [], blind: [], soft: [], gaps: [], hurts: 0, ok: true, time: 0 }; const acts = []; let air = null, trail = [], steps = 0, L = 0; if (cp >= 0) rep.cps.push([cp, 0, -1]);
  const each = () => {
    steps++; const v = S.cam.view(), t = S.time; trail.push([t, v.x, v.y, v.w, v.h]); if (trail.length > 400) trail.shift();
    for (const d of D) { const b = boxOf(d); if (d.e?.dead) continue; const vis = b.x1 > v.x && b.x0 < v.x + v.w && b.y1 > v.y && b.y0 < v.y + v.h; if (vis) d.first ??= t; else if (d.first !== undefined && !d.met) d.first = undefined; const dx = Math.max(b.x0 - h.x, h.x - b.x1, 0), dy = Math.max(b.y0 - h.y, h.y - 62 - b.y1, 0); if (!d.met && Math.hypot(dx, dy) < 100) { d.met = true; const s = d.first === undefined ? 0 : t - d.first; if (s < 1) rep.sight.push(`${d.kind} at ${((b.x0 + b.x1) / 2 / T).toFixed(0)},${(b.y1 / T).toFixed(0)} seen only ${s.toFixed(2)} s before Pim is next to it`); } }
    if (!h.onGround && !h.inWater) { air ??= { t, x: h.x, y: h.y, i: trail.length }; } else if (air) {
      const dur = t - air.t, x = h.x, y = h.y; if (h.onGround) { let since = null; for (const [tt, vx, vy, vw, vh] of trail) { if (tt < air.t - 0.4) continue; const in_ = x > vx + 10 && x < vx + vw - 10 && y > vy + 20 && y < vy + vh - 6; if (in_) since ??= tt; else since = null; } const lead = since === null ? 0 : t - since; const risky = D.some((d) => { const b = boxOf(d); return !d.e?.dead && Math.abs((b.x0 + b.x1) / 2 - x) < (b.x1 - b.x0) / 2 + 5 * T && b.y1 > y - 3 * T && b.y0 < y + 2 * T; }); if (dur > 0.25 && lead < Math.min(0.8, dur)) (risky ? rep.blind : rep.soft).push(`from ${(air.x / T).toFixed(0)},${(air.y / T).toFixed(0)} to ${(x / T).toFixed(0)},${(y / T).toFixed(0)}: landing in view ${lead.toFixed(2)} s of ${dur.toFixed(2)} s`); if (dur > 0.25) rep.gaps.push([+((x - air.x) / T).toFixed(1), +((air.y - y) / T).toFixed(1), +dur.toFixed(2)]); }
      air = null;
    }
    for (const e of S.events.splice(0)) { if (e.t === "checkpoint") rep.cps.push([e.index, +S.playTime.toFixed(1), L]); if (e.t === "hurt") rep.hurts++; if (e.t === "letter") rep.letter = e.index; }
  };
  for (; L < legs.length; L++) {
    const g = legs[L], r = leg(S, W, g, { max }, each); rep.legs.push([g, r.ok ? +r.time.toFixed(2) : null, r.nodes, r.ms]); if (verbose) console.log(JSON.stringify(g), r.ok ? "ok " + r.time.toFixed(2) + " s" : "FAIL " + (r.gave + " best " + r.best), r.nodes, r.ms + " ms", "at", (h.x / T).toFixed(1), (h.y / T).toFixed(1));
    if (!r.ok) { rep.ok = false; rep.fail = `leg ${L} ${JSON.stringify(g)} from ${(h.x / T).toFixed(1)},${(h.y / T).toFixed(1)}: ${r.gave}, came to ${r.best}`; break; } acts.push(...r.acts);
  }
  rep.time = +S.playTime.toFixed(1); rep.acts = encode(acts); rep.steps = steps; rep.end = [Math.round(h.x), Math.round(h.y)]; rep.phase = S.phase; rep.hearts = h.hearts; rep.buttons = `${S.buttons}/${S.level.buttonsTotal}`; rep.S = S; return rep;
}
export { LS, inp, ROUTES };
