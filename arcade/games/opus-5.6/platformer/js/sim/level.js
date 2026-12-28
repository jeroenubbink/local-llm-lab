/* Level format -> parsed level. Pure: no DOM, runs in node. See DESIGN.md "Level" and "Sim conventions". */
(function (root) {
  'use strict';
  const LS = (root.LS = root.LS || {});
  const T = 64;
  LS.TILE = T;
  LS.Levels = LS.Levels || [];

  const TERRAIN = new Set(['#', '%', '=', '^', 'v', '<', '>', '~', 'B', 'U']);
  const CHAR_ENT = { C: 'postbox', E: 'exit', o: 'button', '+': 'tea', L: 'letter', n: 'nipper', s: 'sootling', b: 'burr', g: 'gustling', j: 'jelly', u: 'puffer', '!': 'bell' };
  // floating things: y = centre of the cell, with a radius; [w, h, r]
  const FLOAT = { button: [30, 30, 15], tea: [44, 40, 22], letter: [56, 44, 28], bell: [72, 78, 38], airbell: [120, 120, 60], jelly: [84, 56, 40], puffer: [52, 52, 26], gustling: [76, 56, 34] };
  const STAND = { postbox: [52, 84], exit: [72, 112], nipper: [58, 38], sootling: [46, 46], burr: [52, 52], lever: [44, 60], sign: [60, 72], npc: [50, 80], rod: [30, 96], prop: [64, 64], mill: [96, 96], eel: [44, 44], boss: [64, 64] };

  const near = (g, c, r) => g[r] && g[r][c];
  function parse(def) {
    const w = Math.max(...def.map.map((r) => r.length)), h = def.map.length;
    const g = def.map.map((r) => [...r.padEnd(w, ' ')].map((c) => (c === '.' ? ' ' : c)));
    const ents = [], checkpoints = [];
    let start = null;
    const src = g.map((r) => r.slice());
    // things drawn inside water stand in water: spread '~' into entity cells next to it
    const isThing = (c) => c !== ' ' && c !== '~' && !TERRAIN.has(c) && c !== 'A';
    for (let pass = 0; pass < 3; pass++)
      for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) if (isThing(g[r][c]) && !g[r][c].wet && (near(src, c - 1, r) === '~' || near(src, c + 1, r) === '~' || near(src, c, r - 1) === '~')) src[r][c] = '~';
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
      const ch = g[r][c];
      if (TERRAIN.has(ch) || ch === ' ') continue;
      const wet = src[r][c] === '~'; g[r][c] = wet ? '~' : ' ';
      if (ch === 'S') { start = { x: c * T + 32, y: (r + 1) * T }; continue; }
      if (ch === 'A') {
        let n = 1; while (g[r][c + n] === 'A') { g[r][c + n] = src[r][c + n] === '~' ? '~' : ' '; n++; }
        ents.push({ type: 'awning', cx: c, cy: r, wt: n }); continue;
      }
      if (CHAR_ENT[ch]) ents.push({ type: CHAR_ENT[ch], cx: c, cy: r });
      else throw new Error(`level ${def.id}: unknown map char '${ch}' at column ${c}, row ${r}`);
    }
    for (const e of def.ents || []) { const { x, y, w: ew, h: eh, ...rest } = e; ents.push({ ...rest, cx: x, cy: y, wt: ew, ht: eh }); }
    const out = ents.map((e, i) => place(e, i));
    if (!start) start = { x: 96, y: 128 };
    // postboxes are numbered in the order you meet them: by distance through the open cells from the start
    const dist = new Int32Array(w * h).fill(-1), q = [Math.floor(start.y / T - 1) * w + Math.floor(start.x / T)]; dist[q[0]] = 0;
    for (let i = 0; i < q.length; i++) { const c = q[i] % w, r = (q[i] / w) | 0; for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const C = c + dc, R = r + dr, j = R * w + C; if (C < 0 || R < 0 || C >= w || R >= h || dist[j] >= 0 || g[R][C] === '#' || g[R][C] === '%') continue; dist[j] = dist[q[i]] + 1; q.push(j); } }
    const far = (e) => { if (h > w * 1.5) return start.y - e.y; /* a tower: by height */ const d = dist[e.cy * w + e.cx]; return d < 0 ? 1e9 : d; };
    out.filter((e) => e.type === 'postbox').sort((a, b) => far(a) - far(b)).forEach((e, i) => { e.cp = i; checkpoints.push({ x: e.x, y: e.y }); });
    const regions = (def.regions || []).map((r) => ({ ...r, x: r.x * T, y: r.y * T, w: r.w * T, h: r.h * T, x2: (r.x + r.w) * T, y2: (r.y + r.h) * T }));
    const lv = {
      id: def.id, name: def.name, theme: def.theme, par: def.par || 180, w, h, pw: w * T, ph: h * T, rows: g.map((r) => r.join('')), cells: g.flat(),
      ents: out, regions, start, checkpoints, def, buttonsTotal: out.filter((e) => e.type === 'button').length, lettersTotal: out.filter((e) => e.type === 'letter').length,
    };
    return lv;
  }
  function place(e, i) {
    const o = { ...e, id: e.id ?? null, uid: i, state: 'idle', t: 0, face: e.face || -1, vx: 0, vy: 0, dead: false };
    const cx = e.cx, cy = e.cy;
    if (e.type === 'awning' || e.type === 'net' || e.type === 'crumble' || e.type === 'mover') {
      const wt = e.wt || (e.type === 'mover' ? 3 : 2);
      o.w = wt * T; o.h = e.type === 'mover' ? 28 : 24; o.x = cx * T + o.w / 2; o.y = cy * T; o.squish = 0;
    } else if (FLOAT[e.type]) {
      const [w, h, r] = FLOAT[e.type]; o.w = w; o.h = h; o.r = r; o.x = cx * T + 32; o.y = cy * T + 32;
    } else {
      const [w, h] = STAND[e.type] || [64, 64]; o.w = w; o.h = h; o.x = cx * T + 32; o.y = (cy + 1) * T;
      if (e.type === 'gate') { o.ht = e.ht || 3; o.h = o.ht * T; o.w = (e.wt || 1) * T; o.x = cx * T + o.w / 2; o.open = 0; o.state = 'closed'; }
    }
    o.sx = o.px = o.x; o.sy = o.py = o.y;
    return o;
  }
  LS.Level = { parse, place, TERRAIN, CHAR_ENT };
})(typeof window !== 'undefined' ? window : globalThis);
