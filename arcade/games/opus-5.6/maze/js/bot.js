/* Bots that play MOTHWANE: MW.Bot.create('novice' | 'greedy' | 'careful', seed) -> bot.think(S) returns an input for S.step(). Pure code, runs in node and in the browser (?bot=1).
   greedy  = the plain test player of PLAN.md: walks to the nearest dew, runs from Gloams within 4 tiles. Reacts only every 0.12 s, like a person.
   novice  = a first-time player: looks up every 0.15-0.35 s, notices danger within 4 tiles, picks a wrong way now and then, flits too late or not at all.
   careful = a decent human: looks a few junctions ahead, uses Flit when cornered, goes for moonflowers under pressure, hunts wisps that are close. */
(function (root) {
  'use strict';
  const MW = (root.MW = root.MW || {});
  function create(kind = 'careful', seed = 1) {
    let s0 = (seed * 48271) >>> 0 || 1; const rnd = () => (s0 = (s0 * 48271) % 2147483647) / 2147483647;
    let t = 0, last = { dir: -1, flit: false }, m = null, w = 0;
    const idx = (x, y) => Math.max(0, Math.min(m.h - 1, Math.round(y))) * w + ((Math.round(x) % w) + w) % w;
    const dangerous = (g) => g.mode === 'hunt' || g.mode === 'wander' || (g.mode === 'leave');
    function threat(S, i, from) { // path distance of the nearest dangerous Gloam to cell i
      let b = 99; for (const g of S.gloams) if (dangerous(g)) { const d = m.dist[m.slot[i] * m.N + m.slot[safe(g.x, g.y)]]; if (d < b) b = d; } return b;
    }
    const safe = (x, y) => { const i = idx(x, y); return m.slot[i] >= 0 ? i : idx(m.nest.door.x, m.nest.door.y); };
    function nearest(S, from, ok, blocked) { // BFS over free cells -> { dir, d }
      const q = [from], dir = new Int8Array(w * m.h).fill(-1), dd = new Int16Array(w * m.h).fill(-1); dd[from] = 0;
      for (let a = 0; a < q.length; a++) { const i = q[a]; if (i !== from && ok(i)) return { dir: dir[i], d: dd[i], i }; for (let d = 0; d < 4; d++) { const j = m.next[i * 4 + d]; if (j < 0 || dd[j] >= 0 || (blocked && blocked(j, dd[i] + 1))) continue; dd[j] = dd[i] + 1; dir[j] = i === from ? d : dir[i]; q.push(j); } }
      return null;
    }
    function greedy(S) {
      const p = S.player, i = idx(p.x, p.y); let near = threat(S, i);
      if (near <= 4 && p.bloomT <= 0) { let best = -1, bs = -1e9; for (let d = 0; d < 4; d++) { const j = m.next[i * 4 + d]; if (j < 0) continue; let s = threat(S, j) + rnd() * 0.3; const k = m.next[j * 4 + d]; if (k >= 0) s += threat(S, k) * 0.5; if (s > bs) { bs = s; best = d; } } return { dir: best, flit: false }; }
      const n = nearest(S, i, (j) => S.dew[j]); return { dir: n ? n.dir : p.dir, flit: false };
    }
    function novice(S) {
      const p = S.player, i = idx(p.x, p.y), near = threat(S, i); if (rnd() < 0.08) return { dir: (rnd() * 4) | 0, flit: false };
      if (near <= 4 && p.bloomT <= 0) { let best = p.dir, bs = -1e9; for (let d = 0; d < 4; d++) { const j = m.next[i * 4 + d]; if (j < 0) continue; const s = threat(S, j) + rnd() * 1.2; if (s > bs) { bs = s; best = d; } } return { dir: best, flit: near <= 1 && p.flitCharges > 0 && rnd() < 0.35 }; }
      const n = nearest(S, i, (j) => S.dew[j]); return { dir: n ? n.dir : p.dir, flit: false };
    }
    const KIND = { novice: [novice, 0.25], greedy: [greedy, 0.12], careful: [careful, 0.12] }[kind];
    function careful(S) {
      const p = S.player, i = idx(p.x, p.y), near = threat(S, i), vRel = S.cfg.gloam / S.cfg.luna;
      if (p.bloomT > 1) { // a wisp within reach?
        const go = nearest(S, i, (j) => S.gloams.some((g) => g.mode === 'flee' && safe(g.x, g.y) === j)); if (go && go.d < p.bloomT * S.cfg.luna * 0.45 && go.d < 9) return { dir: go.dir, flit: false };
      }
      const gs = S.gloams.filter(dangerous).map((g) => m.slot[safe(g.x, g.y)]);
      const reach = (j) => { let b = 99; for (const g of gs) b = Math.min(b, m.dist[m.slot[j] * m.N + g]); return b; }; // Gloam distance to j
      const blocked = (j, d) => reach(j) <= d * vRel + 1.2; // a Gloam could be there first
      if (S.gift && S.dist(p.x, p.y, S.gift.x, S.gift.y) < 9) { const gi = idx(S.gift.x, S.gift.y), n = nearest(S, i, (j) => j === gi, blocked); if (n) return { dir: n.dir, flit: false }; }
      if (near <= 6 && p.bloomT <= 0) { const n = nearest(S, i, (j) => S.dew[j] === 2, blocked); if (n && n.d < 8) return { dir: n.dir, flit: false }; }
      const n = nearest(S, i, (j) => S.dew[j] === 1 || (S.dew[j] === 2 && S.dewLeft < 12), blocked) ?? nearest(S, i, (j) => S.dew[j], blocked);
      if (n && p.flitT <= 0 && !(near <= 2)) return { dir: n.dir, flit: false };
      // no safe dew: take the way that leaves the most room
      let best = p.dir, bs = -1e9; for (let d = 0; d < 4; d++) { const j = m.next[i * 4 + d]; if (j < 0) continue; const seen = new Set([i, j]), q = [[j, 1]]; let room = 0; for (let a = 0; a < q.length && a < 60; a++) { const [c, dd] = q[a]; if (reach(c) <= dd * vRel + 0.9) continue; room++; if (dd < 14) for (let e = 0; e < 4; e++) { const k = m.next[c * 4 + e]; if (k >= 0 && !seen.has(k)) { seen.add(k); q.push([k, dd + 1]); } } } const s = room + reach(j) * 0.5 + (S.dew[j] ? 0.5 : 0); if (s > bs) { bs = s; best = d; } }
      let dd = 9; for (const g of S.gloams) if (dangerous(g)) dd = Math.min(dd, Math.hypot(g.x - p.x, g.y - p.y));
      return { dir: best, flit: dd < 1.7 && bs < 8 && p.flitCharges > 0 && p.flitT <= 0 && p.bloomT <= 0 };
    }
    return { kind, think(S) {
      if (m !== S.m) { m = S.m; w = m.w; }
      if (S.phase !== 'play') return { dir: -1, flit: false };
      t -= 1 / 120; if (t > 0) return { dir: last.dir, flit: false, held: true };
      t = KIND[1] * (kind === 'novice' ? 0.6 + 0.8 * rnd() : 1); last = KIND[0](S); // irregular, or its timing locks onto the tile grid and small speed changes swing the results
      return { ...last, held: true };
    } };
  }
  let shared = null; MW.Bot = { create, think: (S) => (shared = shared ?? create('careful', 1)).think(S) };
  if (typeof module !== 'undefined' && module.exports) module.exports = MW;
})(typeof window !== 'undefined' ? window : globalThis);
