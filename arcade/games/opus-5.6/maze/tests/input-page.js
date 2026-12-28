/* Runs inside the page (tools/play.mjs js:maze/tests/input-page.js with Q="?garden=1&skipgate=1"): real key and pad events through the whole chain.
   Hold a direction through a bend, let go, tap the same direction again before the next junction: Luna must take it
   (held = let go after the bend, free = let go before it; freeNoTap is the control: she flies straight on). */
(async () => {
  const G = MW.Game, frame = () => new Promise((r) => requestAnimationFrame(r)), until = async (f, ms = 25000) => { const t = performance.now(); while (!f()) { if (performance.now() - t > ms) return false; await frame(); } return true; };
  if (!(await until(() => G.S && G.S.phase === 'play' && G.state === 'play'))) return 'never started';
  const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1], S = () => G.S, wall = (c, r) => S().wall(c, r), W = G.S.maze.w, H = G.S.maze.h, NAME = ['Right', 'Down', 'Left', 'Up'], PAD = [15, 13, 14, 12];
  const exits = (c, r) => [0, 1, 2, 3].filter((d) => !wall(c + DX[d], r + DY[d]));
  // straight corridor in direction d (2 cells), a bend into e, at least 3 corridor cells, then a junction with both d and e open
  const spots = []; for (let r = 1; r < H - 1; r++) for (let c = 2; c < W - 2; c++) { if (wall(c, r)) continue; const ex = exits(c, r); if (ex.length !== 2) continue;
    for (const e of ex) { const d = (ex.find((x) => x !== e) + 2) % 4; if (d === e || (d + 2) % 4 === e) continue; const bx = c - DX[d], by = r - DY[d]; if (wall(bx, by) || exits(bx, by).length !== 2) continue;
      let x = c + DX[e], y = r + DY[e], n = 1; while (exits(x, y).length === 2 && !wall(x + DX[e], y + DY[e])) { x += DX[e]; y += DY[e]; n++; } const q = exits(x, y); if (n >= 2 && q.length >= 3 && q.includes(d) && q.includes(e) && exits(x + DX[e], y + DY[e]).includes(e) && exits(x + 2 * DX[e], y + 2 * DY[e]).includes(e)) spots.push({ d, e, sx: bx, sy: by, n, jx: x, jy: y }); } }
  const key = (d, down) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code: 'Arrow' + NAME[d], key: 'Arrow' + NAME[d] })), pad = (d, down) => window.__pad(PAD[d], down);
  const run = async (s, press, tap, early) => {
    const p = S().player; Object.assign(p, { x: s.sx, y: s.sy, px: s.sx, py: s.sy, dir: s.d, wish: s.d }); S().lives = 9; for (const g of S().gloams) if (g.mode !== 'nest') { g.x = g.px = S().nest.x; g.y = g.py = S().nest.y; } G.wish = -1; await frame();
    press(s.d, true); if (early) { await frame(); press(s.d, false); } const bent = await until(() => S().player.dir === s.e, 9000); if (!early) press(s.d, false); await frame(); await frame(); if (tap) { press(s.d, true); await frame(); await frame(); press(s.d, false); }
    if (!bent) return 'no bend'; const ok = await until(() => (S().player.x - s.jx) * DX[s.e] + (S().player.y - s.jy) * DY[s.e] > 0.6 || S().player.dir !== s.e, 9000); return ok ? (S().player.dir === s.d ? 'turned' : S().player.dir === s.e ? 'straight' : 'other ' + S().player.dir) : 'timeout'; };
  const out = { spots: spots.length }; for (const s of spots.slice(0, 2)) { const k = `${NAME[s.d]}>${NAME[s.e]}@${s.jx},${s.jy}`; out[k] = { heldKeyTap: await run(s, key, true), heldPadTap: await run(s, pad, true), freeKeyTap: await run(s, key, true, true), freePadTap: await run(s, pad, true, true), freeNoTap: await run(s, key, false, true) }; }
  return out;
})()
