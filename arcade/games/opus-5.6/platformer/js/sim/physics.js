/* Tile collision that cannot tunnel: every move is cut into steps smaller than half a body, one axis at a time. Pure. */
(function (root) {
  'use strict';
  const LS = (root.LS = root.LS || {});
  const T = 64, EPS = 0.01, STEP = 14;
  const HAZ = { '^': 1, v: 1, '<': 1, '>': 1 };

  // full solids. Left and right of the level are walls, above it the top row continues, below it is a pit.
  function solidCell(S, cx, cy) {
    const L = S.level;
    if (cx < 0 || cx >= L.w) return true;
    if (cy >= L.h) return false;
    const i = Math.max(0, cy) * L.w + cx, c = L.cells[i];
    if (c === '#' || c === '%') return true;
    if (c === 'B') return S.swap === 0 && !S.ghost.has(i);
    if (c === 'U') return S.swap === 1 && !S.ghost.has(i);
    return S.dyn[i] === 1;
  }
  const onewayCell = (S, cx, cy) => cx >= 0 && cy >= 0 && cx < S.level.w && cy < S.level.h && S.level.cells[cy * S.level.w + cx] === '=';
  const solidAt = (S, x, y) => solidCell(S, Math.floor(x / T), Math.floor(y / T));
  function boxHits(S, x, y, w, h) { // x centre, y feet
    const x0 = Math.floor((x - w / 2 + EPS) / T), x1 = Math.floor((x + w / 2 - EPS) / T), y0 = Math.floor((y - h + EPS) / T), y1 = Math.floor((y - EPS) / T);
    for (let r = y0; r <= y1; r++) for (let c = x0; c <= x1; c++) if (solidCell(S, c, r)) return true;
    return false;
  }

  /* Move body b {x,y,w,h} by dx, dy. opt: head (px corner correction upwards), foot (px ledge step-up), oneway (default true),
     surfaces (one-way entity tops). Returns {left,right,floor,ceil,surface,stepped}. b.y feet, b.x centre. */
  function move(S, b, dx, dy, opt = {}) {
    const res = { left: false, right: false, floor: false, ceil: false, surface: null, stepped: false, cell: null };
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / STEP));
    let sx = dx / n, sy = dy / n;
    for (let i = 0; i < n; i++) {
      if (sx) {
        const nx = b.x + sx;
        if (!boxHits(S, nx, b.y, b.w, b.h)) b.x = nx;
        else {
          let done = false;
          if (opt.foot && dy >= -4) { // the toes just clip a ledge: step onto it
            const top = Math.floor((b.y - EPS) / T) * T;
            if (b.y - top > 0 && b.y - top <= opt.foot && !boxHits(S, nx, top, b.w, b.h) && !boxHits(S, b.x, top, b.w, b.h)) { b.y = top; b.x = nx; res.stepped = res.floor = true; sy = 0; done = true; }
          }
          if (!done) {
            if (sx > 0) { b.x = Math.floor((b.x + b.w / 2 + sx - EPS) / T) * T - b.w / 2; res.right = true; if (boxHits(S, b.x, b.y, b.w, b.h)) b.x = nx - sx; }
            else { b.x = (Math.floor((b.x - b.w / 2 + sx + EPS) / T) + 1) * T + b.w / 2; res.left = true; if (boxHits(S, b.x, b.y, b.w, b.h)) b.x = nx - sx; }
            sx = 0;
          }
        }
      }
      if (sy) {
        const oy = b.y, ny = b.y + sy;
        if (sy < 0) {
          if (!boxHits(S, b.x, ny, b.w, b.h)) b.y = ny;
          else {
            let fixed = false;
            if (opt.head) for (let k = 2; k <= opt.head && !fixed; k += 2) for (const s of opt.dir > 0 ? [1, -1] : [-1, 1]) {
              if (opt.dir && s !== Math.sign(opt.dir) && k > opt.head * 0.75) continue;
              if (!boxHits(S, b.x + s * k, ny, b.w, b.h) && !boxHits(S, b.x + s * k, oy, b.w, b.h)) { b.x += s * k; b.y = ny; fixed = true; break; }
            }
            if (!fixed) { b.y = (Math.floor((ny - b.h + EPS) / T) + 1) * T + b.h; if (b.y > oy) b.y = oy; res.ceil = true; sy = 0; }
          }
        } else {
          let land = Infinity, surf = null;
          if (boxHits(S, b.x, ny, b.w, b.h)) land = Math.floor((ny - EPS) / T) * T;
          if (opt.oneway !== false) {
            const r = Math.floor((ny - EPS) / T), ty = r * T;
            if (oy <= ty + EPS && ny > ty && ty < land) for (let c = Math.floor((b.x - b.w / 2 + EPS) / T); c <= Math.floor((b.x + b.w / 2 - EPS) / T); c++) if (onewayCell(S, c, r)) { land = ty; break; }
          }
          if (opt.surfaces) for (const s of opt.surfaces) {
            const top = s.y; if (oy <= top + 1.5 + Math.max(0, -(s.vy || 0) / 60) && ny >= top - EPS && top < land && b.x + b.w / 2 > s.x - s.w / 2 + 2 && b.x - b.w / 2 < s.x + s.w / 2 - 2) { land = top; surf = s; }
          }
          if (land <= ny) { b.y = land; res.floor = true; res.surface = surf; sy = 0; } else b.y = ny;
        }
      }
      if (!sx && !sy) break;
    }
    return res;
  }
  // what is under the feet: 'solid' | 'oneway' | null (tiles only)
  function groundUnder(S, x, y, w) {
    const r = Math.floor((y + 1) / T), top = r * T; if (Math.abs(y - top) > 1.5) return null;
    let one = false;
    for (let c = Math.floor((x - w / 2 + EPS) / T); c <= Math.floor((x + w / 2 - EPS) / T); c++) { if (solidCell(S, c, r) && !solidCell(S, c, r - 1)) return 'solid'; if (onewayCell(S, c, r)) one = true; }
    return one ? 'oneway' : null;
  }
  /* does Pim stand on something thin, with a safe place to land straight below? The touch controls show their "down" button then */
  function canDrop(S) {
    const h = S.hero, L = S.level; if (S.phase !== 'play' || !h.onGround || h.inWater || h.hurtT > 0 || !(h.ride || groundUnder(S, h.x, h.y, h.w) === 'oneway')) return false;
    const c0 = Math.floor((h.x - h.w / 2 + EPS) / T), c1 = Math.floor((h.x + h.w / 2 - EPS) / T);
    for (let r = Math.floor((h.y + 1) / T) + 1; r < L.h; r++) { let land = false; for (let c = c0; c <= c1; c++) { if (HAZ[L.cells[r * L.w + c]]) return false; if (solidCell(S, c, r) || onewayCell(S, c, r) || isWater(S, c * T + T / 2, r * T + T / 2)) land = true; } if (land) return true; }
    return false;
  }
  // hazard tiles: a small box in the middle of the thorns, and only when not already moving away from them
  function hazardHit(S, x, y, w, h, vx, vy) {
    const L = S.level, x0 = Math.floor((x - w / 2) / T), x1 = Math.floor((x + w / 2) / T), y0 = Math.floor((y - h) / T), y1 = Math.floor((y - EPS) / T);
    for (let r = Math.max(0, y0); r <= Math.min(L.h - 1, y1); r++) for (let c = Math.max(0, x0); c <= Math.min(L.w - 1, x1); c++) {
      const k = L.cells[r * L.w + c]; if (!HAZ[k]) continue;
      let l = c * T + 12, t = r * T + 12, R = c * T + 52, b = r * T + 52;
      if (k === '^') { if (vy < -40) continue; t = r * T + 34; b = r * T + 64; } else if (k === 'v') { if (vy > 40) continue; t = r * T; b = r * T + 28; }
      else if (k === '<') { if (vx < -40) continue; l = c * T + 36; R = c * T + 64; } else { if (vx > 40) continue; l = c * T; R = c * T + 28; }
      if (x + w / 2 > l && x - w / 2 < R && y > t && y - h < b) return { kind: k, x: c * T + 32, y: r * T + 32 };
    }
    return null;
  }
  function isWater(S, x, y) {
    const L = S.level, c = Math.floor(x / T), r = Math.floor(y / T);
    if (c >= 0 && r >= 0 && c < L.w && r < L.h) { const k = L.cells[r * L.w + c]; if (k === '~') return true; if (k === '#' || k === '%') return false; }
    for (const g of S.waters) if (x >= g.x && x < g.x2 && y >= g.y && y < g.y2) return true;
    return false;
  }
  function waterTop(S, x, y) { let t = Math.floor(y / T) * T; while (t > 0 && isWater(S, x, t - 1)) t -= T; for (const g of S.waters) if (x >= g.x && x < g.x2 && y >= g.y && y < g.y2 && !isWater(S, x, g.y - 1)) return g.y; return t; }
  LS.Phys = { solidCell, onewayCell, solidAt, boxHits, move, groundUnder, canDrop, hazardHit, isWater, waterTop, HAZ };
})(typeof window !== 'undefined' ? window : globalThis);
